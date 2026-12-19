// Sistema de notificaciones: recibe los eventos de los relojes (timers.svelte.ts) y avisa por
// tres canales, según la Configuración:
// 1. En la app: un toast (aria-live="assertive" en el fin de fase) con acciones opcionales.
// 2. Del sistema: Notification API, solo si la pestaña no está visible y hay permiso. Con el
//    service worker activo se usa registration.showNotification; al hacer clic se enfoca la
//    pestaña y se abre el módulo correspondiente.
// 3. Sonido: un tono corto generado con Web Audio (sin archivos), que el navegador solo deja
//    sonar después de una interacción del usuario.
// Las notificaciones son locales del navegador: no hay servidor push.

import { goto } from '$app/navigation';
import { app } from '#lib/state/app.svelte.ts';
import { flow, pomo, onTimerEvent, type TimerEvent } from '#lib/state/timers.svelte.ts';
import { toasts, type ToastAction } from '#lib/state/toasts.svelte.ts';
import { durMin, durMs } from '#lib/format.ts';
import { i18n } from '#lib/i18n.svelte.ts';

export type Permission = 'granted' | 'denied' | 'default' | 'unsupported';

const FIRED_KEY = 'flowtime.alerts';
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

type Tone = 'up' | 'down' | 'done';
/** Notas (Hz) de cada tono: subir al empezar el descanso, bajar al volver al foco. */
const NOTES: Record<Tone, number[]> = { up: [660, 990], down: [990, 660], done: [660, 830, 990] };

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

	play(tone: Tone = 'up', volume = app.settings.sound_volume) {
		const ctx = this.#ctx;
		// Sin una interacción previa el contexto no existe o está suspendido: no se fuerza.
		if (!ctx || ctx.state !== 'running' || volume <= 0) return;
		const peak = 0.25 * (volume / 100) ** 2;
		const t0 = ctx.currentTime + 0.02;
		NOTES[tone].forEach((f, i) => {
			const start = t0 + i * 0.16;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'sine';
			osc.frequency.value = f;
			gain.gain.setValueAtTime(0.0001, start);
			gain.gain.exponentialRampToValueAtTime(peak, start + 0.015);
			gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
			osc.connect(gain).connect(ctx.destination);
			osc.start(start);
			osc.stop(start + 0.34);
		});
	}
}

// ---------- Avisos ----------

class Notify {
	permission = $state<Permission>('default');
	sound = new Sound();
	#fired: string[] = [];
	#queue: TimerEvent[] = [];

	/** Se llama una vez al montar la app. */
	init() {
		this.refreshPermission();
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
		if (s.notify_sound) this.sound.play(a.tone);
		if (s.notify_system) void this.system(a.title(), a.msg(), URL_OF[e.type], e.type);
	}

	/** Textos, icono, tono y acciones de cada evento. */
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
					tone: 'up' as Tone,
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
					tone: 'down' as Tone,
					title: () => t().restEnded,
					msg: () => (running ? t().focusStarts : t().focusNow),
					actions: running ? [] : [act(() => t().startFocus, () => stillWork() && !pomo.running, () => pomo.play(), true)]
				};
			}
			case 'pomoComplete':
				return {
					icon: 'check',
					tone: 'done' as Tone,
					title: () => t().cycleDone,
					msg: () => t().pomoDone(durMs(e.value)),
					actions: []
				};
			case 'flowRest':
				return {
					icon: 'rest',
					tone: 'down' as Tone,
					title: () => t().flowRestDone(durMin(e.value)),
					msg: () => t().flowRestBody,
					actions: [act(() => t().backToWork, () => flow.active === 'rest', () => flow.toggle('work'), true)]
				};
			case 'flowReminder':
				return {
					icon: 'clock',
					tone: 'up' as Tone,
					title: () => t().reminderTitle(durMin(e.value)),
					msg: () => t().reminderBody,
					actions: [act(() => t().startRest, () => flow.active === 'work', () => flow.toggle('rest'), true)]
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

	/** Botón Probar de Configuración: es una interacción, así que el audio queda activado. */
	async test(volume = app.settings.sound_volume) {
		await this.sound.unlock();
		this.sound.play('up', volume);
	}
}

export const notify = new Notify();
