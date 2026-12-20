// Estado global de la app: cuenta, ajustes, pares, historial y avisos.
// La app requiere cuenta: todo se guarda en la API. Solo las sesiones terminadas que no se
// pudieron enviar (sin conexión) esperan en localStorage y se suben al volver.

import { api, ApiError, type Pair, type Session, type SessionIn, type Settings, type User, type Week } from '#lib/api.ts';
import { addDays, dayKey, parseDay, weekStartKey } from '#lib/format.ts';
import { browserLang, errorText, i18n, toLang, type Lang } from '#lib/i18n.svelte.ts';
import { signInPath, startPath } from '#lib/routes.ts';
import { goto } from '$app/navigation';
import { toasts, type ToastOptions } from './toasts.svelte.ts';
import { claimLocal, clearLocal, KEYS } from './local.ts';

const PENDING_KEY = KEYS.pending;
/** Idioma elegido sin sesión (presentación, Entrar, Crear cuenta) o el último de la cuenta. */
const LANG_KEY = 'flowtime.lang';
/** "Pantalla al abrir" de la última cuenta que entró en este navegador; se borra al salir. Sirve
 *  para abrir la app sin conexión desde / (la PWA), donde el servidor no puede redirigir. */
const START_KEY = KEYS.start;
const HISTORY_LIMIT = 50;

export const DEFAULT_SETTINGS: Settings = {
	lang: guestLang(),
	start_view: 'home',
	week_start: 'mon',
	h12: false,
	show_seconds: true,
	clock_style: 'circular',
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

/** Idioma sin sesión: el elegido en este navegador o, si no, el del navegador. */
export function guestLang(): Lang {
	try {
		return toLang(localStorage.getItem(LANG_KEY), browserLang());
	} catch {
		return browserLang();
	}
}

/** Pantalla al abrir recordada de la última cuenta (para abrir sin conexión), o null. */
export function rememberedStart(): string | null {
	try {
		return localStorage.getItem(START_KEY);
	} catch {
		return null;
	}
}

function store(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		/* almacenamiento bloqueado: se ignora */
	}
}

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
	/** Último correo usado, para rellenar Entrar tras cerrar sesión. */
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
	 * Los datos vienen de la API; mientras llegan (o sin conexión) los días salen vacíos, más
	 * las sesiones pendientes de enviar.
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

	/**
	 * Arranque de la app (al montar las vistas con sesión). Si ya se cargó la cuenta al entrar o
	 * al registrarse, no hace nada. Devuelve false si no hay sesión: quien llama redirige a
	 * Entrar. Sin conexión con el servidor la app sigue abierta con los valores por defecto.
	 */
	async init(): Promise<boolean> {
		if (this.user) {
			this.ready = true;
			return true;
		}
		try {
			this.#adopt(await api.me());
			await this.#loadAccount();
		} catch (e) {
			this.user = null;
			if (e instanceof ApiError && e.status === 401) {
				store(START_KEY, null);
				return false;
			}
			// Sin conexión: se sigue con lo guardado en este navegador.
			this.pending = readJSON<SessionIn[]>(PENDING_KEY, []);
			console.warn(e);
		}
		this.ready = true;
		return true;
	}

	/**
	 * True si al entrar se descartó estado local de otra cuenta; la app deja entonces los relojes
	 * a cero (ver (app)/+layout.svelte). Se consume al leerlo con takeDiscarded().
	 */
	#discarded = false;

	takeDiscarded() {
		const d = this.#discarded;
		this.#discarded = false;
		return d;
	}

	/** Fija la cuenta y se queda solo con el estado local que es suyo. */
	#adopt(user: User) {
		this.user = user;
		if (claimLocal(user.id)) this.#discarded = true;
		this.pending = readJSON<SessionIn[]>(PENDING_KEY, []);
	}

	/** Idioma sin sesión (selector de la presentación, Entrar y Crear cuenta). */
	setGuestLang(lang: Lang) {
		this.settings = { ...this.settings, lang };
		store(LANG_KEY, lang);
	}

	#savePending() {
		writeJSON(PENDING_KEY, this.pending);
	}

	async #loadAccount() {
		const [settings, pairs] = await Promise.all([api.settings(), api.pairs()]);
		this.settings = settings;
		this.pairs = pairs;
		this.lastEmail = this.user?.email ?? '';
		this.#remember();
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

	/** Recuerda idioma y pantalla al abrir de la cuenta en este navegador. */
	#remember() {
		store(LANG_KEY, this.settings.lang);
		store(START_KEY, startPath(this.settings.start_view));
	}

	/** Sube las sesiones terminadas que no se pudieron enviar (sin conexión). */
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
		if (e instanceof ApiError && e.status === 401 && this.user) return this.#expired();
		this.toastError(e);
	}

	/** La sesión caducó en el servidor: se sale y se vuelve a Entrar, de vuelta a esta vista. */
	#expired() {
		this.#signedOut();
		this.toast(() => i18n.t.errors.session_expired, { kind: 'error', key: 'error' });
		goto(signInPath(location.pathname + location.search), { replaceState: true });
	}

	#signedOut() {
		this.lastEmail = this.user?.email ?? this.lastEmail;
		this.user = null;
		this.ready = false;
		this.history = [];
		this.total = 0;
		this.week = null;
		this.pairs = DEFAULT_PAIRS.map((p) => ({ ...p }));
		// El idioma se mantiene: la presentación sigue en el de la cuenta que acaba de salir.
		this.settings = { ...DEFAULT_SETTINGS, lang: this.settings.lang, timezone: browserTimezone() };
		store(START_KEY, null);
	}

	// ---------- Cuenta ----------

	async login(email: string, password: string) {
		this.#adopt(await api.login({ email, password }));
		await this.#loadAccount();
	}

	/** Crea la cuenta con el idioma elegido en la presentación. */
	async signup(name: string, email: string, password: string) {
		this.#adopt(await api.signup({ name, email, password, timezone: browserTimezone(), lang: this.settings.lang }));
		await this.#loadAccount();
	}

	/**
	 * Cierra la sesión: primero intenta subir a esta cuenta las sesiones pendientes y después
	 * borra todo el estado local de usuario, para que no pase a la siguiente cuenta. (Los relojes
	 * en curso los guarda antes quien llama, con saveLiveTimers.)
	 */
	async logout() {
		await this.#flushPending();
		try {
			await api.logout();
		} catch {
			/* aunque falle la red, se cierra en este dispositivo */
		}
		this.#signedOut();
		this.pending = [];
		clearLocal();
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
		if (patch.lang || patch.start_view) this.#remember();
		if (!this.user) return Promise.resolve();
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

	async #pairs(remote: () => Promise<Pair[]>) {
		if (!this.user) return;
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
		return this.#pairs(() => api.updatePair(id, { is_selected: true }));
	}

	addPair(work_min: number, rest_min: number) {
		return this.#pairs(() => api.createPair({ work_min, rest_min }));
	}

	deletePair(id: number) {
		if (this.pairs.length < 2) return;
		return this.#pairs(() => api.deletePair(id));
	}

	// ---------- Sesiones ----------

	/** Guarda una sesión terminada. Devuelve true si quedó en el servidor. */
	async saveSession(s: SessionIn): Promise<boolean> {
		let expired = false;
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
				expired = e instanceof ApiError && e.status === 401;
			}
		}
		// Sin conexión (o con la sesión caducada) queda pendiente y se sube al volver a entrar.
		this.pending = [...this.pending, s];
		this.#savePending();
		if (expired) this.#expired();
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

// El idioma de la interfaz es el de los ajustes (de la cuenta o, sin sesión, el elegido en este
// navegador o el del navegador).
i18n.use(() => app.settings.lang);
