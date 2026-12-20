// Relojes de Flowtime y Pomodoro. Se calculan en el cliente con marcas de tiempo
// (Date.now()), nunca sumando ticks, y su estado se guarda en localStorage para
// sobrevivir a una recarga. Al terminar, la sesión se envía con POST /sessions.

import { app } from './app.svelte.ts';
import { durMs, MIN } from '#lib/format.ts';
import { i18n } from '#lib/i18n.svelte.ts';

import { KEYS } from './local.ts';

const KEY = KEYS.timers;

export type Phase = 'work' | 'rest';

/**
 * Evento de un reloj que puede generar un aviso (ver notify.svelte.ts).
 * `at` es el instante en que ocurrió (no cuando se detectó) y `key` lo identifica para no
 * avisar dos veces del mismo, aunque se detecte de nuevo tras una recarga o en otra pestaña.
 */
export interface TimerEvent {
	type: 'pomoWorkEnd' | 'pomoRestEnd' | 'pomoComplete' | 'flowRest' | 'flowReminder';
	at: number;
	key: string;
	/** Trabajo acumulado (pomoComplete) o minutos del aviso (flowRest, flowReminder). */
	value: number;
}

let onEvent: (e: TimerEvent) => void = () => {};
/** Registra quién recibe los eventos de los relojes (el sistema de notificaciones). */
export function onTimerEvent(fn: (e: TimerEvent) => void) {
	onEvent = fn;
}

/** Mínimo de trabajo para guardar una sesión (igual que la maqueta). */
const MIN_SAVE_MS = 1000;

const iso = (ts: number) => new Date(ts).toISOString();
const secs = (ms: number) => Math.round(ms / 1000);

// ---------- Flowtime ----------

class Flow {
	active = $state<Phase | null>(null);
	pairId = $state<number | null>(null);
	parked = $state<Record<number, Record<Phase, number>>>({});

	get viewingOther() {
		return !!this.active && !!app.user && this.pairId !== null && this.pairId !== app.selected?.id;
	}
	lastPhase = $state<Phase>('work');
	// Los bloques completados se conservan al empezar otro manualmente.
	completed = $state({ work: 0, rest: 0 });
	limits = $state({ work: 90 * MIN, rest: 30 * MIN });
	since = $state(0);
	totals = $state({ work: 0, rest: 0 });
	start = $state(0);

	/** El tiempo de una pestaña suspendida nunca se suma después del vencimiento. */
	elapsed(p: Phase, t = app.now) {
		const saved = this.totals[p];
		if (this.active !== p) return saved;
		return saved + Math.max(0, Math.min(t - this.since, this.limits[p] - saved));
	}

	left(p: Phase, t = app.now) {
		return Math.max(0, this.limits[p] - this.elapsed(p, t));
	}

	syncPair(id: number, work: number, rest: number) {
		// La selección solo cambia la vista mientras otro par está en marcha.
		if (this.live && this.pairId !== null && this.pairId !== id) {
			if (this.active) return;
			if (this.totals.work || this.totals.rest) this.parked[this.pairId] = this.totals;
			this.totals = this.parked[id] ?? { work: 0, rest: 0 };
			delete this.parked[id];
			this.lastPhase = 'work';
			this.since = 0;
		}
		this.pairId = id;
		this.limits = { work: work * MIN, rest: rest * MIN };
		if (this.live) persist();
	}

	pause(t = Date.now()) {
		if (!this.active) return;
		this.lastPhase = this.active;
		this.totals[this.active] = this.elapsed(this.active, t);
		this.active = null;
	}

	pauseRunning() {
		this.pause();
		persist();
	}

	toggle(p: Phase) {
		if (this.viewingOther) return;
		const t = Date.now();
		const was = this.active === p;
		this.pause(t);
		if (!was) {
			pomo.pause(t);
			if (!this.left(p, t)) {
				this.completed[p] += this.totals[p];
				this.totals[p] = 0;
			}
			this.lastPhase = p;
			this.active = p;
			this.since = t;
			this.start ||= t;
		}
		app.now = t;
		persist();
	}

	reset(p: Phase) {
		if (this.viewingOther) return;
		if (this.active === p) this.pause();
		this.totals[p] = 0;
		if (!this.totals.work && !this.totals.rest && !this.active && !this.completed.work && !this.completed.rest && !Object.keys(this.parked).length) this.start = 0;
		persist();
	}

	/** Empieza desde Inicio: trabajo en marcha. */
	begin() {
		this.toggle('work');
	}

	async finish() {
		const t = Date.now();
		this.pause(t);
		let work = this.completed.work + this.totals.work;
		let rest = this.completed.rest + this.totals.rest;
		for (const saved of Object.values(this.parked)) {
			work += saved.work;
			rest += saved.rest;
		}
		this.parked = {};
		this.completed = { work: 0, rest: 0 };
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
			app.toast(() => (synced ? i18n.t.saved(durMs(work)) : i18n.t.savedLocal(durMs(work))), { kind: 'ok' });
		}
	}

	get live() {
		return !!this.start;
	}

	/** La fase vence aunque estén desactivados los avisos. */
	nextDue() {
		if (!this.active) return 0;
		const end = this.since + this.limits[this.active] - this.totals[this.active];
		const reminder = this.since + app.settings.break_reminder_min * MIN;
		return this.active === 'work' && reminder > app.now ? Math.min(reminder, end) : end;
	}

	/** Comprueba los avisos de Flowtime en el instante t. */
	check(t: number): TimerEvent | null {
		if (!app.ready || !this.active) return null;
		const phase = this.active;
		if (!this.left(phase, t)) {
			const at = this.since + this.limits[phase] - this.totals[phase];
			this.pause(t);
			persist();
			if (phase === 'rest' && app.settings.notify_flow) {
				return { type: 'flowRest', at, key: `flow-rest:${this.start}:${at}`, value: this.limits.rest / MIN };
			}
			return null;
		}
		const m = app.settings.break_reminder_min;
		if (this.active === 'work' && m && t - this.since >= m * MIN) {
			return { type: 'flowReminder', at: this.since + m * MIN, key: `flow-remind:${this.since}:${m}`, value: m };
		}
		return null;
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
	next(natural: boolean): TimerEvent | null {
		const t = natural ? this.endAt : Date.now();
		const left = natural ? 0 : this.leftAt(t);
		this.start ||= t;
		const key = `pomo:${this.start}:${t}`;
		if (this.phase === 'work') {
			this.workDone += this.len - left;
			this.cyclesDone++;
			if (this.cycle >= app.settings.pomo_cycles) {
				const work = this.workDone;
				this.complete(t, natural);
				return natural ? { type: 'pomoComplete', at: t, key, value: work } : null;
			}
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
		if (!natural) return null;
		return { type: this.phase === 'rest' ? 'pomoWorkEnd' : 'pomoRestEnd', at: t, key, value: 0 };
	}

	/**
	 * Termina el Pomodoro y guarda la sesión. Si terminó solo (`natural`), el aviso lo da el
	 * sistema de notificaciones; si se saltó a mano la última fase, un aviso normal.
	 */
	async complete(t: number, natural = false) {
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
		if (!natural) app.toast(() => i18n.t.pomoDone(durMs(work)), { kind: 'ok' });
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
			app.toast(() => (synced ? i18n.t.saved(durMs(work)) : i18n.t.savedLocal(durMs(work))), { kind: 'ok' });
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
				flow: {
					active: flow.active, since: flow.since, totals: flow.totals, start: flow.start,
					pairId: flow.pairId, parked: flow.parked, lastPhase: flow.lastPhase, limits: flow.limits, completed: flow.completed
				},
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

/**
 * Al cerrar sesión: termina y guarda en la cuenta lo que haya en curso (Flowtime y Pomodoro),
 * para no perderlo ni dejarlo a la siguiente cuenta.
 */
export async function saveLiveTimers() {
	if (flow.live) await flow.finish();
	if (pomo.live) await pomo.finish();
}

/** Deja los dos relojes a cero y borra su copia en localStorage. */
export function resetTimers() {
	flow.active = null;
	flow.completed = { work: 0, rest: 0 };
	flow.pairId = null;
	flow.parked = {};
	flow.lastPhase = 'work';
	flow.limits = { work: 90 * MIN, rest: 30 * MIN };
	flow.since = 0;
	flow.totals = { work: 0, rest: 0 };
	flow.start = 0;
	pomo.init();
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* se ignora */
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
	if (saved !== null && saved.v === 1 && saved.flow && saved.pomo) {
		Object.assign(flow, saved.flow);
		Object.assign(pomo, saved.pomo);
	} else {
		pomo.init();
	}
}

/**
 * Se llama en cada tick, al volver a la pestaña y a la hora exacta del próximo aviso: avanza las
 * fases de Pomodoro que hayan llegado a cero y comprueba los avisos de Flowtime. Si se han
 * acumulado varias fases (pestaña cerrada o dormida), solo se avisa de la última.
 */
export function tickTimers() {
	app.now = Date.now();
	let guard = 0;
	let last: TimerEvent | null = null;
	while (pomo.running && pomo.endAt <= app.now && guard++ < 100) last = pomo.next(true) ?? last;
	if (last) onEvent(last);
	const f = flow.check(app.now);
	if (f) onEvent(f);
}

/** Próximo instante en que un reloj debe avisar (0 si ninguno). */
export function nextDue() {
	const due = [pomo.running ? pomo.endAt : 0, flow.nextDue()].filter(Boolean);
	return due.length ? Math.min(...due) : 0;
}
