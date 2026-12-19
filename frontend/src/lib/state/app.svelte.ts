// Estado global de la app: cuenta, ajustes, pares, historial y avisos.
// Con sesión iniciada todo se guarda en la API; sin sesión, ajustes y pares viven en
// localStorage y las sesiones terminadas quedan pendientes hasta que el usuario entre.

import { api, ApiError, type Pair, type Session, type SessionIn, type Settings, type User, type Week } from '#lib/api.ts';
import { addDays, dayKey, parseDay, weekStartKey } from '#lib/format.ts';
import { browserLang, errorText, i18n, toLang } from '#lib/i18n.svelte.ts';
import { toasts, type ToastOptions } from './toasts.svelte.ts';

const LOCAL_KEY = 'flowtime.local';
const PENDING_KEY = 'flowtime.pending';
const HISTORY_LIMIT = 50;

export const DEFAULT_SETTINGS: Settings = {
	lang: browserLang(),
	start_view: 'home',
	week_start: 'mon',
	h12: false,
	show_seconds: true,
	chain_phases: true,
	timezone: browserTimezone(),
	pomo_work_min: 25,
	pomo_rest_min: 5,
	pomo_cycles: 4,
	// Notificaciones: las del sistema necesitan permiso, así que empiezan desactivadas.
	notify_system: false,
	notify_sound: true,
	sound_volume: 60,
	notify_pomo: true,
	notify_flow: true,
	break_reminder_min: 0,
	sound_tone: 'bell',
	sound_repeat: 1
};

const DEFAULT_PAIRS: Pair[] = [
	{ id: 1, work_min: 90, rest_min: 30, position: 0, is_selected: true },
	{ id: 2, work_min: 50, rest_min: 10, position: 1, is_selected: false },
	{ id: 3, work_min: 25, rest_min: 5, position: 2, is_selected: false }
];

export function browserTimezone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	} catch {
		return 'UTC';
	}
}

function readJSON<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function writeJSON(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		/* almacenamiento lleno o bloqueado: se ignora */
	}
}

/** Fila del historial tal como la pinta la interfaz. */
export interface HistoryRow {
	key: string;
	mode: 'flow' | 'pomo';
	start: number;
	work: number;
	pending: boolean;
}

const toView = (m: SessionIn['mode']): HistoryRow['mode'] => (m === 'flowtime' ? 'flow' : 'pomo');

class App {
	ready = $state(false);
	user = $state<User | null>(null);
	/** Último correo usado, para rellenar el formulario de acceso tras cerrar sesión. */
	lastEmail = $state('');
	settings = $state<Settings>({ ...DEFAULT_SETTINGS });
	pairs = $state<Pair[]>(DEFAULT_PAIRS.map((p) => ({ ...p })));
	history = $state<Session[]>([]);
	total = $state(0);
	week = $state<Week | null>(null);
	pending = $state<SessionIn[]>([]);
	/** Reloj compartido que avanza cada 250 ms; los relojes se derivan de él. */
	now = $state(Date.now());

	selected = $derived(this.pairs.find((p) => p.is_selected) ?? this.pairs[0]);

	/** Historial combinado (servidor + pendientes), del más reciente al más antiguo. */
	rows = $derived.by<HistoryRow[]>(() => {
		const server = this.history.map((s) => ({
			key: `s${s.id}`,
			mode: toView(s.mode),
			start: Date.parse(s.started_at),
			work: s.work_seconds * 1000,
			pending: false
		}));
		const local = this.pending.map((s, i) => ({
			key: `p${i}-${s.started_at}`,
			mode: toView(s.mode),
			start: Date.parse(s.started_at),
			work: s.work_seconds * 1000,
			pending: true
		}));
		return [...server, ...local].sort((a, b) => b.start - a.start);
	});

	count = $derived(this.total + this.pending.length);

	/**
	 * Semana actual según el inicio de semana: 7 días con el trabajo de cada uno en milisegundos.
	 * Con sesión los datos vienen de la API; sin sesión (o mientras llegan) se calcula aquí.
	 */
	weekDays = $derived.by(() => {
		// Marca de día local a partir del reloj compartido, para que el gráfico cambie a medianoche.
		const today = dayKey(this.now);
		const first = weekStartKey(today, this.settings.week_start);
		const server = this.week && this.week.week_start === this.settings.week_start && parseDay(this.week.days[0].date) === first;
		const days = Array.from({ length: 7 }, (_, i) => {
			const ts = addDays(first, i);
			const work = server ? this.week!.days[i].work_seconds * 1000 : 0;
			return { ts, work, today: ts === today, future: ts > today };
		});
		for (const s of this.pending) {
			const k = dayKey(Date.parse(s.started_at));
			const d = days.find((x) => dayKey(x.ts) === k);
			if (d) d.work += s.work_seconds * 1000;
		}
		return days;
	});

	// ---------- Avisos ----------

	/** Aviso dentro de la app (ver toasts.svelte.ts). */
	toast(msg: string | (() => string), o?: ToastOptions) {
		toasts.push(msg, o);
	}

	/** Aviso de error (red, guardado, validación). */
	toastError(e: unknown) {
		toasts.push(() => errorText(e), { kind: 'error', key: 'error' });
	}

	// ---------- Arranque ----------

	async init() {
		this.pending = readJSON<SessionIn[]>(PENDING_KEY, []);
		this.#loadLocal();
		try {
			this.user = await api.me();
			await this.#loadAccount();
		} catch (e) {
			if (!(e instanceof ApiError && e.status === 401)) console.warn(e);
			this.user = null;
		}
		this.ready = true;
	}

	#loadLocal() {
		const local = readJSON<{ settings?: Partial<Settings>; pairs?: Pair[] }>(LOCAL_KEY, {});
		this.settings = {
			...DEFAULT_SETTINGS,
			...local.settings,
			lang: toLang(local.settings?.lang, browserLang()),
			timezone: browserTimezone()
		};
		this.pairs = local.pairs?.length ? local.pairs : DEFAULT_PAIRS.map((p) => ({ ...p }));
	}

	#saveLocal() {
		if (!this.user) writeJSON(LOCAL_KEY, { settings: this.settings, pairs: this.pairs });
	}

	#savePending() {
		writeJSON(PENDING_KEY, this.pending);
	}

	async #loadAccount() {
		const [settings, pairs] = await Promise.all([api.settings(), api.pairs()]);
		this.settings = settings;
		this.pairs = pairs;
		this.lastEmail = this.user?.email ?? '';
		// Mantiene la zona horaria del usuario al día con la del navegador.
		const tz = browserTimezone();
		if (settings.timezone !== tz) {
			this.settings = await api.updateSettings({ timezone: tz }).catch(() => settings);
		}
		await this.#flushPending();
		await this.refreshHistory();
	}

	async refreshHistory(limit = Math.max(HISTORY_LIMIT, this.history.length)) {
		if (!this.user) return;
		try {
			const [list, week] = await Promise.all([api.sessions(limit), api.week()]);
			this.history = list.items;
			this.total = list.total;
			this.week = week;
		} catch (e) {
			this.#handle(e);
		}
	}

	/** Vuelve a pedir la semana actual (al entrar en Inicio o al cambiar el inicio de semana). */
	async refreshWeek() {
		if (!this.user) return;
		try {
			this.week = await api.week();
		} catch (e) {
			this.#handle(e);
		}
	}

	/** Carga el historial completo (hasta 500) para "Ver todo". */
	async loadAllHistory() {
		if (this.user && this.history.length < this.total) await this.refreshHistory(500);
	}

	/** Sube las sesiones terminadas sin conexión o sin cuenta. */
	async #flushPending() {
		if (!this.user || !this.pending.length) return;
		const left: SessionIn[] = [];
		let sent = 0;
		for (const s of this.pending) {
			try {
				await api.createSession(s);
				sent++;
			} catch (e) {
				// Las rechazadas por datos no válidos se descartan; el resto se reintenta luego.
				if (!(e instanceof ApiError && e.status === 400)) left.push(s);
			}
		}
		this.pending = left;
		this.#savePending();
		if (sent) this.toast(() => i18n.t.synced(sent));
	}

	#handle(e: unknown) {
		if (e instanceof ApiError && e.status === 401 && this.user) {
			this.#signedOut();
			this.toast(() => i18n.t.errors.session_expired, { kind: 'error', key: 'error' });
			return;
		}
		this.toastError(e);
	}

	#signedOut() {
		this.lastEmail = this.user?.email ?? this.lastEmail;
		this.user = null;
		this.history = [];
		this.total = 0;
		this.week = null;
		this.#loadLocal();
	}

	// ---------- Cuenta ----------

	async login(email: string, password: string) {
		this.user = await api.login({ email, password });
		await this.#loadAccount();
	}

	async signup(name: string, email: string, password: string) {
		this.user = await api.signup({ name, email, password, timezone: browserTimezone() });
		await this.#loadAccount();
	}

	async logout() {
		try {
			await api.logout();
		} catch {
			/* aunque falle la red, se cierra en este dispositivo */
		}
		this.#signedOut();
	}

	async updateMe(patch: { name?: string; email?: string }) {
		this.user = await api.updateMe(patch);
	}

	async changePassword(current: string, next: string) {
		await api.changePassword({ current, new: next });
	}

	// ---------- Ajustes ----------

	#settingsQueue: Promise<unknown> = Promise.resolve();
	#settingsSeq = 0;

	/**
	 * Cambio parcial de ajustes: se ve al instante y se guarda en la cuenta. Los cambios seguidos
	 * (varios selectores tocados en poco tiempo) se envían en orden, uno tras otro, y solo la
	 * respuesta del último se aplica, para que una respuesta antigua no deshaga uno más nuevo.
	 */
	updateSettings(patch: Partial<Settings>) {
		const prev = this.settings;
		this.settings = { ...prev, ...patch };
		if (!this.user) return Promise.resolve(this.#saveLocal());
		const seq = ++this.#settingsSeq;
		const run = async () => {
			try {
				const saved = await api.updateSettings(patch);
				if (seq === this.#settingsSeq) this.settings = saved;
				if (patch.week_start && patch.week_start !== prev.week_start) await this.refreshWeek();
			} catch (e) {
				// Solo se deshace lo que pedía este cambio.
				const undo = Object.fromEntries(Object.keys(patch).map((k) => [k, prev[k as keyof Settings]]));
				this.settings = { ...this.settings, ...undo };
				this.#handle(e);
			}
		};
		const done = this.#settingsQueue.then(run);
		this.#settingsQueue = done;
		return done;
	}

	// ---------- Pares ----------

	async #pairs(remote: () => Promise<Pair[]>, local: (ps: Pair[]) => Pair[]) {
		if (!this.user) {
			this.pairs = local(this.pairs.map((p) => ({ ...p })));
			return this.#saveLocal();
		}
		try {
			this.pairs = await remote();
		} catch (e) {
			this.#handle(e);
		}
	}

	selectPair(id: number) {
		if (this.selected?.id === id) return;
		// Cambio inmediato en pantalla; la API confirma después.
		this.pairs = this.pairs.map((p) => ({ ...p, is_selected: p.id === id }));
		return this.#pairs(
			() => api.updatePair(id, { is_selected: true }),
			(ps) => ps
		);
	}

	addPair(work_min: number, rest_min: number) {
		return this.#pairs(
			() => api.createPair({ work_min, rest_min }),
			(ps) => [
				...ps.map((p) => ({ ...p, is_selected: false })),
				{ id: Date.now(), work_min, rest_min, position: ps.length, is_selected: true }
			]
		);
	}

	deletePair(id: number) {
		if (this.pairs.length < 2) return;
		return this.#pairs(
			() => api.deletePair(id),
			(ps) => {
				const i = ps.findIndex((p) => p.id === id);
				const wasSel = ps[i]?.is_selected;
				ps.splice(i, 1);
				if (wasSel) ps[Math.max(0, i - 1)].is_selected = true;
				return ps;
			}
		);
	}

	// ---------- Sesiones ----------

	/** Guarda una sesión terminada. Devuelve true si quedó en el servidor. */
	async saveSession(s: SessionIn): Promise<boolean> {
		if (this.user) {
			try {
				await api.createSession(s);
				await this.refreshHistory();
				return true;
			} catch (e) {
				if (e instanceof ApiError && e.status === 400) {
					this.toastError(e);
					return false;
				}
				if (e instanceof ApiError && e.status === 401) this.#signedOut();
			}
		}
		this.pending = [...this.pending, s];
		this.#savePending();
		return false;
	}

	async clearHistory() {
		this.pending = [];
		this.#savePending();
		if (this.user) {
			try {
				await api.clearSessions();
			} catch (e) {
				return this.#handle(e);
			}
			await this.refreshHistory(HISTORY_LIMIT);
		}
	}
}

export const app = new App();

// El idioma de la interfaz es el de los ajustes (de la cuenta o, sin sesión, del navegador).
i18n.use(() => app.settings.lang);
