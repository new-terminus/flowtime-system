// Sistema de notificaciones: recibe los eventos de los relojes (timers.svelte.ts) y avisa por
// tres canales, según la Configuración:
// 1. En la app: un toast (aria-live="assertive" en el fin de fase) con acciones opcionales.
// 2. Del sistema: Notification API, solo si la pestaña no está visible y hay permiso. Con el
//    service worker activo se usa registration.showNotification; al hacer clic se enfoca la
//    pestaña y se abre el módulo correspondiente.
// 3. Sonido: el tono elegido en Configuración, el mismo para todos los avisos (catálogo
//    sintetizado con Web Audio, sin archivos), repetido 1 a 3 veces. El navegador solo lo deja sonar después de una interacción.
// Las notificaciones son locales del navegador: no hay servidor push.

import { KEYS } from '#lib/state/local.ts';
import { goto } from '$app/navigation';
import { app } from '#lib/state/app.svelte.ts';
import { flow, pomo, onTimerEvent, type TimerEvent } from '#lib/state/timers.svelte.ts';
import { toasts, type ToastAction } from '#lib/state/toasts.svelte.ts';
import { durMin, durMs } from '#lib/format.ts';
import type { Tone } from '#lib/api.ts';
import { i18n } from '#lib/i18n.svelte.ts';

export type Permission = 'granted' | 'denied' | 'default' | 'unsupported';

const FIRED_KEY = KEYS.alerts;
/** Un evento más antiguo que esto (pestaña cerrada o dormida) ya no suena ni sale del sistema. */
const FRESH_MS = 5 * 60_000;

const URL_OF: Record<TimerEvent['type'], string> = {
	pomoWorkEnd: '/pomodoro',
	pomoRestEnd: '/pomodoro',
	pomoComplete: '/pomodoro',
	flowRest: '/flowtime',
	flowReminder: '/flowtime'
};

// ---------- Sonido (Web Audio) ----------

interface Voice {
	/** Frecuencia en Hz y, si se indica, a la que baja al apagarse. */
	f: number;
	to?: number;
	type?: OscillatorType;
	/** Retraso desde el inicio del tono, ataque y caída en segundos. */
	at?: number;
	attack?: number;
	decay: number;
	level?: number;
}

/** Un oscilador con envolvente exponencial: la pieza con la que se arman todos los tonos. */
function partial(ctx: AudioContext, out: AudioNode, t: number, p: Voice) {
	const start = t + (p.at ?? 0);
	const attack = p.attack ?? 0.005;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = p.type ?? 'sine';
	osc.frequency.setValueAtTime(p.f, start);
	if (p.to) osc.frequency.exponentialRampToValueAtTime(p.to, start + p.decay);
	gain.gain.setValueAtTime(0.0001, start);
	gain.gain.exponentialRampToValueAtTime(p.level ?? 1, start + attack);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + p.decay);
	osc.connect(gain).connect(out);
	osc.start(start);
	osc.stop(start + p.decay + 0.05);
}

/** Parciales de un golpe: [múltiplo de la fundamental, nivel, caída]. */
const strike = (f: number, parts: [number, number, number][], extra: Omit<Voice, 'f' | 'decay'> = {}): Voice[] =>
	parts.map(([m, level, decay]) => ({ ...extra, f: f * m, to: extra.to ? f * m * extra.to : undefined, level, decay }));

/**
 * Catálogo de tonos, todos de menos de 2 s y sintetizados (sin archivos):
 * - Campana: golpe en sol5 con parciales inarmónicos y caída larga.
 * - Suave: dos notas triangulares (do–mi) con ataque lento.
 * - Digital: tres pitidos cuadrados, cortos y agudos.
 * - Madera: dos golpes secos que bajan de tono, como un bloque de madera.
 * - Cristal: arpegio muy agudo (sol6–do7–mi7) con brillo.
 * - Gong: golpe grave con parciales inarmónicos y una caída lenta que baja un poco.
 * - Burbuja: dos "plops" que suben de tono muy deprisa.
 * - Arpa: arpegio rápido de cinco notas (do mayor) pulsadas.
 * - Marimba: dos notas de láminas, con su parcial de 4× y caída corta.
 * - Pulso: cuatro latidos graves y suaves, cada uno algo más flojo.
 * - Brisa: una nota que sube despacio, con ataque lento, como un soplo.
 * - Zen: cuenco tibetano; dos fundamentales casi iguales que baten y parciales altos.
 */
const TONE_DEFS: Record<Tone, { dur: number; parts: Voice[] }> = {
	bell: {
		dur: 1.5,
		parts: strike(784, [[1, 1, 1.45], [2, 0.45, 1.1], [2.76, 0.3, 0.8], [5.4, 0.12, 0.4]])
	},
	soft: {
		dur: 1.2,
		parts: [
			{ f: 523.25, type: 'triangle', attack: 0.09, decay: 0.9, level: 0.8 },
			{ f: 659.25, type: 'triangle', at: 0.24, attack: 0.09, decay: 0.95, level: 0.75 }
		]
	},
	digital: {
		dur: 0.42,
		parts: [0, 0.13, 0.26].map((at) => ({ f: 1568, type: 'square' as const, at, attack: 0.003, decay: 0.08, level: 0.3 }))
	},
	wood: {
		dur: 0.32,
		parts: [
			{ f: 820, to: 520, attack: 0.002, decay: 0.1, level: 1 },
			{ f: 1640, type: 'triangle', attack: 0.002, decay: 0.04, level: 0.3 },
			{ f: 1000, to: 620, at: 0.15, attack: 0.002, decay: 0.1, level: 0.9 },
			{ f: 2000, type: 'triangle', at: 0.15, attack: 0.002, decay: 0.04, level: 0.25 }
		]
	},
	glass: {
		dur: 1.35,
		parts: [1568, 2093, 2637].flatMap((f, i) => [
			{ f, at: i * 0.09, attack: 0.003, decay: 1.05, level: 0.55 },
			{ f: f * 2.01, at: i * 0.09, attack: 0.003, decay: 0.4, level: 0.15 }
		])
	},
	gong: {
		dur: 1.9,
		parts: strike(98, [[1, 1, 1.85], [1.48, 0.6, 1.6], [2.09, 0.5, 1.35], [2.56, 0.4, 1.1], [3.9, 0.25, 0.75], [5.3, 0.12, 0.5]], {
			attack: 0.03,
			to: 0.985
		})
	},
	bubble: {
		dur: 0.36,
		parts: [
			{ f: 380, to: 1150, attack: 0.004, decay: 0.13, level: 0.9 },
			{ f: 520, to: 1560, at: 0.17, attack: 0.004, decay: 0.13, level: 0.75 }
		]
	},
	harp: {
		dur: 1.1,
		parts: [523.25, 659.25, 783.99, 1046.5, 1318.5].map((f, i) => ({ f, type: 'triangle' as const, at: i * 0.06, attack: 0.003, decay: 0.75, level: 0.55 }))
	},
	marimba: {
		dur: 0.6,
		parts: [783.99, 1046.5].flatMap((f, i) => [
			{ f, at: i * 0.16, attack: 0.002, decay: 0.38, level: 0.9 },
			{ f: f * 3.93, at: i * 0.16, attack: 0.002, decay: 0.08, level: 0.25 }
		])
	},
	pulse: {
		dur: 0.9,
		parts: [0, 0.22, 0.44, 0.66].map((at, i) => ({ f: 330, type: 'triangle' as const, at, attack: 0.03, decay: 0.18, level: 0.9 - i * 0.18 }))
	},
	breeze: {
		dur: 1.5,
		parts: [
			{ f: 587.33, to: 880, attack: 0.35, decay: 1.4, level: 0.6 },
			{ f: 880, to: 1318.5, attack: 0.45, decay: 1.2, level: 0.18 }
		]
	},
	zen: {
		dur: 1.95,
		parts: [
			{ f: 432, attack: 0.02, decay: 1.9, level: 0.6 },
			{ f: 434.5, attack: 0.02, decay: 1.9, level: 0.5 },
			{ f: 432 * 2.71, attack: 0.02, decay: 1.3, level: 0.22 },
			{ f: 432 * 5.1, attack: 0.02, decay: 0.7, level: 0.08 }
		]
	}
};

/** Pausa entre repeticiones del tono. */
const REPEAT_GAP = 0.25;

class Sound {
	#ctx: AudioContext | null = null;

	/** Crea o reanuda el contexto de audio. Solo funciona dentro de una interacción del usuario. */
	async unlock() {
		try {
			this.#ctx ??= new AudioContext();
			if (this.#ctx.state === 'suspended') await this.#ctx.resume();
		} catch {
			/* sin Web Audio: no hay sonido */
		}
	}

	/** Toca un tono `times` veces seguidas. Devuelve si ha sonado. */
	play(tone: Tone = app.settings.sound_tone, times: number = app.settings.sound_repeat, volume = app.settings.sound_volume): boolean {
		const ctx = this.#ctx;
		// Sin una interacción previa el contexto no existe o está suspendido: no se fuerza.
		if (!ctx || ctx.state !== 'running' || volume <= 0) return false;
		// Un tono desconocido (p. ej. de una versión más nueva guardada en el navegador) suena como Campana.
		const def = TONE_DEFS[tone] ?? TONE_DEFS.bell;
		const master = ctx.createGain();
		master.gain.value = 0.3 * (volume / 100) ** 2;
		master.connect(ctx.destination);
		const t0 = ctx.currentTime + 0.02;
		for (let i = 0; i < times; i++) {
			const t = t0 + i * (def.dur + REPEAT_GAP);
			def.parts.forEach((p) => partial(ctx, master, t, p));
		}
		// Para quien quiera saber qué ha sonado (las pruebas de punta a punta lo escuchan).
		dispatchEvent(new CustomEvent('flowtime:sound', { detail: { tone, times, volume } }));
		return true;
	}
}

// ---------- Avisos ----------

class Notify {
	permission = $state<Permission>('default');
	sound = new Sound();
	#fired: string[] = [];
	#queue: TimerEvent[] = [];

	/** Se llama una vez al montar la app. */
	#started = false;

	/** Se llama al montar la app; tras cerrar sesión y volver a entrar no repite los oyentes. */
	init() {
		this.refreshPermission();
		if (this.#started) return;
		this.#started = true;
		try {
			this.#fired = JSON.parse(localStorage.getItem(FIRED_KEY) ?? '[]');
		} catch {
			this.#fired = [];
		}
		onTimerEvent((e) => this.handle(e));
		// El audio solo se puede activar tras una interacción: la primera la aprovecha.
		const unlock = () => void this.sound.unlock();
		addEventListener('pointerdown', unlock, { capture: true });
		addEventListener('keydown', unlock, { capture: true });
		// Si el permiso cambia desde el navegador, el estado de Configuración se actualiza.
		navigator.permissions
			?.query({ name: 'notifications' })
			.then((s) => (s.onchange = () => this.refreshPermission()))
			.catch(() => {});
		// Clic en una notificación mostrada por el service worker: abre el módulo.
		navigator.serviceWorker?.addEventListener('message', (e) => {
			if (e.data?.type === 'open' && typeof e.data.url === 'string') goto(e.data.url);
		});
	}

	/** Olvida los avisos ya dados (al cerrar sesión; su copia en localStorage ya se borró). */
	forget() {
		this.#fired = [];
	}

	refreshPermission() {
		this.permission = typeof Notification === 'undefined' ? 'unsupported' : (Notification.permission as Permission);
	}

	/** Pide permiso (solo desde la opción de Configuración). Devuelve si quedó concedido. */
	async requestPermission(): Promise<boolean> {
		if (typeof Notification === 'undefined') return false;
		try {
			await Notification.requestPermission();
		} catch {
			/* navegadores antiguos con callback: se lee el estado igualmente */
		}
		this.refreshPermission();
		return this.permission === 'granted';
	}

	/** Procesa los eventos que llegaron antes de cargar los ajustes. */
	flush() {
		const q = this.#queue;
		this.#queue = [];
		q.forEach((e) => this.handle(e));
	}

	handle(e: TimerEvent) {
		if (!app.ready) {
			this.#queue.push(e);
			return;
		}
		const s = app.settings;
		// Los eventos en cola se detectaron con los ajustes locales: se vuelven a comprobar.
		if (e.type === 'flowRest' && !s.notify_flow) return;
		if (e.type === 'flowReminder' && !s.break_reminder_min) return;
		if (this.#fired.includes(e.key)) return;
		this.#fired = [...this.#fired.slice(-29), e.key];
		try {
			localStorage.setItem(FIRED_KEY, JSON.stringify(this.#fired));
		} catch {
			/* sin almacenamiento */
		}

		const fresh = Date.now() - e.at < FRESH_MS;
		const t = () => i18n.t;
		const isPomo = e.type.startsWith('pomo');
		if (isPomo && !s.notify_pomo) {
			// Sin avisos de Pomodoro, el final del ciclo sigue siendo un aviso normal de sesión guardada.
			if (e.type === 'pomoComplete') app.toast(() => t().pomoDone(durMs(e.value)), { kind: 'ok' });
			return;
		}
		// Los avisos de Flowtime vencidos ya no sirven de nada.
		if (!isPomo && !fresh) return;

		const a = this.#alert(e);
		toasts.push(a.msg, {
			kind: 'phase',
			key: `phase:${isPomo ? 'pomo' : e.type}`,
			icon: a.icon,
			title: a.title,
			live: fresh ? 'assertive' : 'polite',
			actions: a.actions
		});
		if (!fresh) return;
		if (s.notify_sound) this.sound.play(s.sound_tone, s.sound_repeat);
		if (s.notify_system) void this.system(a.title(), a.msg(), URL_OF[e.type], e.type);
	}

	/** Textos, icono y acciones de cada evento. */
	#alert(e: TimerEvent) {
		const t = () => i18n.t;
		const stillRest = () => pomo.phase === 'rest' && !pomo.done;
		const stillWork = () => pomo.phase === 'work' && !pomo.done;
		const act = (label: () => string, ok: () => boolean, run: () => void, primary = false): ToastAction => ({
			label,
			primary,
			run: () => ok() && run()
		});
		switch (e.type) {
			case 'pomoWorkEnd': {
				const running = pomo.running;
				return {
					icon: 'rest',
					title: () => t().focusEnded,
					msg: () => (running ? t().restStarts : t().restNow),
					actions: running
						? [act(() => t().skip, stillRest, () => pomo.next(false))]
						: [
								act(() => t().startRest, () => stillRest() && !pomo.running, () => pomo.play(), true),
								act(() => t().skip, stillRest, () => pomo.next(false))
							]
				};
			}
			case 'pomoRestEnd': {
				const running = pomo.running;
				return {
					icon: 'work',
					title: () => t().restEnded,
					msg: () => (running ? t().focusStarts : t().focusNow),
					actions: running ? [] : [act(() => t().startFocus, () => stillWork() && !pomo.running, () => pomo.play(), true)]
				};
			}
			case 'pomoComplete':
				return {
					icon: 'check',
					title: () => t().cycleDone,
					msg: () => t().pomoDone(durMs(e.value)),
					actions: []
				};
			case 'flowRest':
				return {
					icon: 'rest',
					title: () => t().flowRestDone(durMin(e.value)),
					msg: () => t().flowRestBody,
					actions: [act(() => t().backToWork, () => flow.live && !flow.active && !flow.left('rest') && !pomo.running, () => flow.toggle('work'), true)]
				};
			case 'flowReminder':
				return {
					icon: 'clock',
					title: () => t().reminderTitle(durMin(e.value)),
					msg: () => t().reminderBody,
					actions: [act(() => t().pauseBtn, () => flow.active === 'work', () => flow.pauseRunning(), true)]
				};
		}
	}

	/** Notificación del sistema, solo con la pestaña oculta y con permiso. */
	async system(title: string, body: string, url: string, tag: string) {
		if (document.visibilityState === 'visible') return;
		this.refreshPermission();
		if (this.permission !== 'granted') return;
		const opts: NotificationOptions = { body, tag, icon: '/icon-192.png', badge: '/icon-192.png', data: { url } };
		try {
			const reg = await navigator.serviceWorker?.getRegistration();
			if (reg?.active) {
				await reg.showNotification(title, opts);
				return;
			}
		} catch {
			/* sin service worker: se usa la API directa */
		}
		try {
			const n = new Notification(title, opts);
			n.onclick = () => {
				window.focus();
				goto(url);
				n.close();
			};
		} catch {
			/* el navegador no permite crearla aquí */
		}
	}

	/**
	 * Vista previa desde Configuración (botón Probar y al elegir un tono): es una interacción,
	 * así que el audio queda activado.
	 */
	async preview(tone: Tone, times: number = 1, volume = app.settings.sound_volume) {
		await this.sound.unlock();
		this.sound.play(tone, times, volume);
	}
}

export const notify = new Notify();
