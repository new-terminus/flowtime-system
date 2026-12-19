// Relojes de Flowtime y Pomodoro. Se calculan en el cliente con marcas de tiempo
// (Date.now()), nunca sumando ticks, y su estado se guarda en localStorage para
// sobrevivir a una recarga. Al terminar, la sesión se envía con POST /sessions.

import { app } from './app.svelte.ts';
import { durMs, MIN } from '#lib/format.ts';

const KEY = 'flowtime.timers';

export type Phase = 'work' | 'rest';

/** Mínimo de trabajo para guardar una sesión (igual que la maqueta). */
const MIN_SAVE_MS = 1000;

const iso = (ts: number) => new Date(ts).toISOString();
const secs = (ms: number) => Math.round(ms / 1000);

// ---------- Flowtime ----------

class Flow {
	active = $state<Phase | null>(null);
	since = $state(0);
	totals = $state({ work: 0, rest: 0 });
	start = $state(0);

	/** Tiempo acumulado de una fase en el instante t. */
	elapsed(p: Phase, t = app.now) {
		return this.totals[p] + (this.active === p ? Math.max(0, t - this.since) : 0);
	}

	pause(t = Date.now()) {
		if (!this.active) return;
		this.totals[this.active] += t - this.since;
		this.active = null;
	}

	/** Botón de reproducir de un reloj: pausa si está en marcha; si no, cambia a esa fase. */
	toggle(p: Phase) {
		const t = Date.now();
		const was = this.active === p;
		this.pause(t);
		if (!was) {
			pomo.pause(t);
			this.active = p;
			this.since = t;
			this.start ||= t;
		}
		app.now = t;
		persist();
	}

	reset(p: Phase) {
		if (this.active === p) this.pause();
		this.totals[p] = 0;
		if (!this.totals.work && !this.totals.rest && !this.active) this.start = 0;
		persist();
	}

	/** Empieza desde Inicio: trabajo en marcha. */
	begin() {
		const t = Date.now();
		pomo.pause(t);
		this.active = 'work';
		this.since = this.start = t;
		app.now = t;
		persist();
	}

	async finish() {
		const t = Date.now();
		this.pause(t);
		const { work, rest } = this.totals;
		const start = this.start;
		this.totals = { work: 0, rest: 0 };
		this.start = 0;
		persist();
		if (work >= MIN_SAVE_MS) {
			const synced = await app.saveSession({
				mode: 'flowtime',
				started_at: iso(start),
				ended_at: iso(t),
				work_seconds: Math.max(1, secs(work)),
				rest_seconds: secs(rest),
				cycles_completed: 0
			});
			app.toast(synced ? `Guardado: ${durMs(work)} de trabajo` : `Guardado en este dispositivo: ${durMs(work)}`);
		}
	}

	get live() {
		return !!this.start;
	}
}

// ---------- Pomodoro ----------

class Pomo {
	phase = $state<Phase>('work');
	cycle = $state(1);
	len = $state(25 * MIN);
	left = $state(25 * MIN);
	running = $state(false);
	endAt = $state(0);
	workDone = $state(0);
	restDone = $state(0);
	cyclesDone = $state(0);
	start = $state(0);
	done = $state(false);

	phaseMin(p: Phase) {
		return p === 'work' ? app.settings.pomo_work_min : app.settings.pomo_rest_min;
	}

	init() {
		this.phase = 'work';
		this.cycle = 1;
		this.running = false;
		this.workDone = this.restDone = this.cyclesDone = 0;
		this.start = 0;
		this.done = false;
		this.len = this.left = this.phaseMin('work') * MIN;
	}

	/** Tiempo restante de la fase en el instante t. */
	leftAt(t = app.now) {
		return this.running ? Math.max(0, this.endAt - t) : this.left;
	}

	/** Trabajo acumulado (fases terminadas + la actual). */
	work(t = app.now) {
		return this.workDone + (this.phase === 'work' && !this.done ? this.len - this.leftAt(t) : 0);
	}

	rest(t = app.now) {
		return this.restDone + (this.phase === 'rest' && !this.done ? this.len - this.leftAt(t) : 0);
	}

	pause(t = Date.now()) {
		if (!this.running) return;
		this.left = this.leftAt(t);
		this.running = false;
	}

	play() {
		const t = Date.now();
		if (this.done) this.init();
		if (this.running) this.pause(t);
		else {
			flow.pause(t);
			this.running = true;
			this.endAt = t + this.left;
			this.start ||= t;
		}
		app.now = t;
		persist();
	}

	/** Empieza desde Inicio. */
	begin() {
		const t = Date.now();
		if (this.done) this.init();
		flow.pause(t);
		this.running = true;
		this.endAt = t + this.left;
		this.start = t;
		app.now = t;
		persist();
	}

	reset() {
		if (this.done) this.init();
		this.left = this.len;
		if (this.running) this.endAt = Date.now() + this.len;
		persist();
	}

	/**
	 * Pasa a la siguiente fase. `natural` indica que la fase llegó a cero: entonces la
	 * siguiente empieza justo donde acabó la anterior (aunque la pestaña estuviera cerrada)
	 * y solo sigue en marcha si está activado "Encadenar fases".
	 */
	next(natural: boolean) {
		const t = natural ? this.endAt : Date.now();
		const left = natural ? 0 : this.leftAt(t);
		this.start ||= t;
		if (this.phase === 'work') {
			this.workDone += this.len - left;
			this.cyclesDone++;
			if (this.cycle >= app.settings.pomo_cycles) return this.complete(t);
			this.phase = 'rest';
		} else {
			this.restDone += this.len - left;
			this.phase = 'work';
			this.cycle++;
		}
		this.len = this.left = this.phaseMin(this.phase) * MIN;
		this.running = this.running && (!natural || app.settings.chain_phases);
		if (this.running) this.endAt = t + this.len;
		persist();
	}

	async complete(t: number) {
		this.running = false;
		this.left = 0;
		this.done = true;
		persist();
		const work = this.workDone;
		if (work >= MIN_SAVE_MS) {
			await app.saveSession({
				mode: 'pomodoro',
				started_at: iso(this.start),
				ended_at: iso(t),
				work_seconds: Math.max(1, secs(work)),
				rest_seconds: secs(this.restDone),
				cycles_completed: this.cyclesDone
			});
		}
		app.toast(`Pomodoro completado: ${durMs(work)} de trabajo`);
	}

	/** Botón de detener: guarda lo hecho hasta ahora y vuelve al principio. */
	async finish() {
		const t = Date.now();
		const work = this.work(t);
		const rest = this.rest(t);
		const s = {
			mode: 'pomodoro' as const,
			started_at: iso(this.start),
			ended_at: iso(t),
			work_seconds: Math.max(1, secs(work)),
			rest_seconds: secs(rest),
			cycles_completed: this.cyclesDone
		};
		this.init();
		persist();
		if (work >= MIN_SAVE_MS) {
			const synced = await app.saveSession(s);
			app.toast(synced ? `Guardado: ${durMs(work)} de trabajo` : `Guardado en este dispositivo: ${durMs(work)}`);
		}
	}

	/** Ajusta la fase en espera cuando cambian los minutos en Ajustes. */
	syncLength() {
		if (!this.running && this.left === this.len && !this.done) {
			this.len = this.left = this.phaseMin(this.phase) * MIN;
			persist();
		}
	}

	get live() {
		return !!this.start && !this.done;
	}
}

export const flow = new Flow();
export const pomo = new Pomo();

// ---------- Persistencia ----------

function persist() {
	try {
		localStorage.setItem(
			KEY,
			JSON.stringify({
				v: 1,
				flow: { active: flow.active, since: flow.since, totals: flow.totals, start: flow.start },
				pomo: {
					phase: pomo.phase,
					cycle: pomo.cycle,
					len: pomo.len,
					left: pomo.left,
					running: pomo.running,
					endAt: pomo.endAt,
					workDone: pomo.workDone,
					restDone: pomo.restDone,
					cyclesDone: pomo.cyclesDone,
					start: pomo.start,
					done: pomo.done
				}
			})
		);
	} catch {
		/* sin almacenamiento: los relojes siguen funcionando en memoria */
	}
}

/** Restaura los relojes guardados; si no hay nada, deja el Pomodoro listo para empezar. */
export function restoreTimers() {
	let saved: { v?: number; flow?: Partial<Flow>; pomo?: Partial<Pomo> } | null = null;
	try {
		saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
	} catch {
		saved = null;
	}
	if (saved?.v === 1 && saved.flow && saved.pomo) {
		Object.assign(flow, saved.flow);
		Object.assign(pomo, saved.pomo);
	} else {
		pomo.init();
	}
}

/** Se llama en cada tick: avanza las fases de Pomodoro que hayan llegado a cero. */
export function tickTimers() {
	app.now = Date.now();
	let guard = 0;
	while (pomo.running && pomo.endAt <= app.now && guard++ < 100) pomo.next(true);
}
