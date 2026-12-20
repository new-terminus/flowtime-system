// Cliente de la API (mismo origen, /api). La cookie de sesión viaja sola.

/** Error de la API. `code` es estable (p. ej. email_taken) y la interfaz lo traduce. */
export class ApiError extends Error {
	constructor(
		public status: number,
		public code: string,
		message: string
	) {
		super(message);
	}
}

export type Mode = 'flowtime' | 'pomodoro';

export interface User {
	id: number;
	name: string;
	email: string;
}

export interface Settings {
	lang: 'es' | 'en';
	start_view: 'home' | 'flow' | 'pomo';
	week_start: 'mon' | 'sun';
	h12: boolean;
	show_seconds: boolean;
	clock_style: 'circular' | 'digital' | 'analog' | 'flip';
	chain_phases: boolean;
	timezone: string;
	pomo_work_min: number;
	pomo_rest_min: number;
	pomo_cycles: number;
	notify_system: boolean;
	notify_sound: boolean;
	/** 0 a 100. */
	sound_volume: number;
	notify_pomo: boolean;
	notify_flow: boolean;
	/** Recordatorio de pausa en Flowtime: 0 (desactivado), 25, 50 o 90 min. */
	break_reminder_min: 0 | 25 | 50 | 90;
	/** Tono de todos los avisos. */
	sound_tone: Tone;
	/** Veces que suena el tono: 1 a 3. */
	sound_repeat: 1 | 2 | 3;
}

/** Tonos sintetizados con Web Audio (ver notify.svelte.ts), en el orden del selector. */
export const TONES = ['bell', 'soft', 'digital', 'wood', 'glass', 'gong', 'bubble', 'harp', 'marimba', 'pulse', 'breeze', 'zen'] as const;
export type Tone = (typeof TONES)[number];

export interface PomoPreset {
	id: number;
	work_min: number;
	rest_min: number;
	cycles: number;
}

export interface Pair {
	id: number;
	work_min: number;
	rest_min: number;
	position: number;
	is_selected: boolean;
}

export interface SessionIn {
	mode: Mode;
	started_at: string;
	ended_at: string;
	work_seconds: number;
	rest_seconds: number;
	cycles_completed: number;
}

export interface Session extends SessionIn {
	id: number;
}

/** Semana actual (según week_start) en la zona horaria del usuario: siempre 7 días en orden. */
export interface Week {
	timezone: string;
	week_start: Settings['week_start'];
	days: { date: string; work_seconds: number; future: boolean; today: boolean }[];
	total_seconds: number;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
	let res: Response;
	try {
		res = await fetch('/api' + path, {
			method,
			credentials: 'same-origin',
			// Siempre JSON fuera de GET: SvelteKit trata como formulario entre sitios (y rechaza
			// con 403) cualquier POST/PATCH/DELETE sin Content-Type.
			headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
	} catch {
		throw new ApiError(0, 'network', 'Sin conexión con el servidor');
	}
	if (res.status === 204) return undefined as T;
	const data = await res.json().catch(() => ({}));
	if (!res.ok) throw new ApiError(res.status, data.code ?? 'generic', data.error ?? `Error ${res.status}`);
	return data as T;
}

export const api = {
	signup: (b: { name: string; email: string; password: string; timezone: string; lang: Settings['lang'] }) =>
		request<User>('POST', '/auth/signup', b),
	login: (b: { email: string; password: string }) => request<User>('POST', '/auth/login', b),
	logout: () => request<void>('POST', '/auth/logout'),
	me: () => request<User>('GET', '/me'),
	updateMe: (b: Partial<Pick<User, 'name' | 'email'>>) => request<User>('PATCH', '/me', b),
	changePassword: (b: { current: string; new: string }) => request<void>('POST', '/me/password', b),
	settings: () => request<Settings>('GET', '/settings'),
	updateSettings: (b: Partial<Settings>) => request<Settings>('PATCH', '/settings', b),
	pairs: () => request<Pair[]>('GET', '/pairs'),
	presets: () => request<PomoPreset[]>('GET', '/pomo-presets'),
	savePreset: (preset: Omit<PomoPreset, 'id'>) => request<PomoPreset[]>('POST', '/pomo-presets', preset),
	deletePreset: (id: number) => request<PomoPreset[]>('DELETE', `/pomo-presets/${id}`),
	createPair: (b: { work_min: number; rest_min: number }) => request<Pair[]>('POST', '/pairs', b),
	updatePair: (id: number, b: Partial<Omit<Pair, 'id'>>) => request<Pair[]>('PATCH', `/pairs/${id}`, b),
	deletePair: (id: number) => request<Pair[]>('DELETE', `/pairs/${id}`),
	sessions: (limit: number) => request<{ items: Session[]; total: number }>('GET', `/sessions?limit=${limit}`),
	week: () => request<Week>('GET', '/sessions/week'),
	createSession: (b: SessionIn) => request<Session>('POST', '/sessions', b),
	clearSessions: () => request<{ deleted: number }>('DELETE', '/sessions')
};
