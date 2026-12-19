// Traducciones de la interfaz (español e inglés) sin librerías: un diccionario por idioma con
// las mismas claves (el inglés se comprueba contra el español al compilar) y una rune con el
// idioma actual. Los componentes leen `i18n.t`, así que el cambio de idioma es inmediato.

export type Lang = 'es' | 'en';
export const LANGS: Lang[] = ['es', 'en'];

const es = {
	// Navegación y cuenta
	home: 'Inicio',
	settings: 'Configuración',
	mainNav: 'Navegación principal',
	myAccount: 'Mi cuenta',
	running: ', en curso',
	paused: ', en pausa',
	logout: 'Cerrar sesión',
	loggedOut: 'Sesión cerrada',
	close: 'Cerrar',
	access: 'Acceso',
	signIn: 'Entrar',
	signUp: 'Crear cuenta',
	name: 'Nombre',
	email: 'Correo',
	password: 'Contraseña',
	hello: (name: string) => `Hola, ${name}`,

	// Fases y modos
	work: 'Trabajo',
	rest: 'Descanso',
	workLower: 'trabajo',
	restLower: 'descanso',
	cycles: 'Ciclos',

	// Inicio
	weekAria: 'Trabajo de esta semana',
	ofWork: 'de trabajo',
	thisWeek: 'Esta semana',
	recent: 'Historial reciente',
	showAll: (n: number) => `Ver todo (${n})`,
	showLess: 'Ver menos',
	pendingSync: 'Pendiente de sincronizar',
	notSynced: ' · sin sincronizar',
	noSessions: 'Sin sesiones todavía',
	start: 'Empezar',
	open: (mode: string) => `Abrir ${mode}`,
	launch: (mode: string) => `Iniciar ${mode}`,
	pausedAt: (time: string) => `En pausa · ${time}`,
	notYet: 'Aún no ha llegado',

	// Flowtime
	finishSave: 'Terminar y guardar sesión',
	pairsToggle: 'Pares de trabajo y descanso',
	pairs: 'Pares',
	newPair: 'Nuevo par',
	pause: (what: string) => `Pausar ${what}`,
	resume: (what: string) => `Reanudar ${what}`,
	startPhase: (what: string) => `Iniciar ${what}`,
	resetPhase: (what: string) => `Reiniciar ${what}`,
	pairLabel: (w: string, r: string) => `Trabajo ${w}, descanso ${r}`,
	deletePair: (w: string, r: string) => `Eliminar par ${w} y ${r}`,
	delete: 'Eliminar',
	workMinutes: 'Trabajo en minutos',
	restMinutes: 'Descanso en minutos',
	cancel: 'Cancelar',
	savePair: 'Guardar par',

	// Pomodoro
	pomoTimer: 'Temporizador Pomodoro',
	completed: 'Completado',
	cycleOf: (c: number, n: number) => `Ciclo ${c} de ${n}`,
	resetPhaseBtn: 'Reiniciar fase',
	pauseBtn: 'Pausar',
	again: 'Empezar de nuevo',
	resumeBtn: 'Reanudar',
	begin: 'Comenzar',
	finishPomo: 'Terminar Pomodoro',
	skipToRest: 'Saltar a descanso',
	skipToWork: 'Saltar a trabajo',
	pomoSettings: 'Ajustes',
	less: (what: string) => `Menos ${what}`,
	more: (what: string) => `Más ${what}`,
	cyclesLower: 'ciclos',

	// Avisos de los relojes
	saved: (d: string) => `Guardado: ${d} de trabajo`,
	savedLocal: (d: string) => `Guardado en este dispositivo: ${d}`,
	pomoDone: (d: string) => `Pomodoro completado: ${d} de trabajo`,
	synced: (n: number) => (n === 1 ? '1 sesión sincronizada' : `${n} sesiones sincronizadas`),

	// Configuración
	account: 'Cuenta',
	saveName: 'Guardar nombre',
	saveEmail: 'Guardar correo',
	change: 'Cambiar',
	currentPassword: 'Contraseña actual',
	newPassword: 'Contraseña nueva',
	currentPh: 'Actual',
	newPh: 'Nueva',
	save: 'Guardar',
	noSession: 'Sin sesión',
	logIn: 'Iniciar sesión',
	general: 'General',
	language: 'Idioma',
	languageSet: (l: string) => `Idioma: ${l}`,
	startView: 'Pantalla al abrir',
	willOpen: (v: string) => `Se abrirá en ${v}`,
	weekStart: 'Inicio de semana',
	monday: 'Lunes',
	sunday: 'Domingo',
	timeFormat: 'Formato de hora',
	timers: 'Temporizadores',
	showSeconds: 'Segundos en Flowtime',
	chainPhases: 'Encadenar fases en Pomodoro',
	data: 'Datos',
	history: 'Historial',
	sessions: (n: number) => (n === 1 ? '1 sesión' : `${n} sesiones`),
	confirm: 'Confirmar',
	clear: 'Borrar',
	exported: (n: number) => `Historial exportado: ${n === 1 ? '1 sesión' : `${n} sesiones`}`,
	cleared: 'Historial borrado',
	nameUpdated: 'Nombre actualizado',
	emailUpdated: 'Correo actualizado',
	passwordUpdated: 'Contraseña actualizada',
	csvFile: 'flowtime-historial.csv',
	csvHeader: ['modo', 'inicio', 'trabajo_min'],

	// Fechas y horas
	today: 'Hoy',
	yesterday: 'Ayer',
	weekdays: ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'],
	initials: ['D', 'L', 'M', 'X', 'J', 'V', 'S'],
	am: 'a. m.',
	pm: 'p. m.',

	// Errores (los de la API llegan con un código estable)
	errors: {
		generic: 'Algo salió mal',
		network: 'Sin conexión con el servidor',
		name_required: 'Escribe tu nombre',
		name_too_long: 'El nombre es demasiado largo',
		invalid_email: 'Correo no válido',
		password_too_short: 'La contraseña necesita al menos 6 caracteres',
		email_taken: 'Ya hay una cuenta con ese correo',
		invalid_credentials: 'Correo o contraseña incorrectos',
		current_password_required: 'Escribe tu contraseña actual',
		new_password_too_short: 'La nueva contraseña necesita al menos 6 caracteres',
		wrong_password: 'La contraseña actual no es correcta',
		invalid_minutes: 'Los minutos deben estar entre 1 y 600',
		pair_select_other: 'Para cambiar de par, selecciona otro',
		pair_not_found: 'Par no encontrado',
		last_pair: 'No se puede borrar el último par',
		not_found: 'Ruta no encontrada',
		db_unavailable: 'Base de datos no disponible',
		internal: 'Error interno del servidor',
		json_required: 'El cuerpo debe ser JSON',
		invalid_json: 'Datos no válidos',
		unauthorized: 'Inicia sesión para continuar',
		session_expired: 'Tu sesión ha caducado',
		invalid_id: 'Identificador no válido',
		invalid_limit: 'Límite no válido',
		invalid_mode: 'Modo no válido',
		missing_times: 'Faltan la hora de inicio o de fin',
		end_before_start: 'La sesión termina antes de empezar',
		end_in_future: 'La sesión no puede terminar en el futuro',
		negative_values: 'Los valores no pueden ser negativos',
		no_work: 'La sesión no tiene tiempo de trabajo',
		time_exceeds_duration: 'El tiempo registrado supera la duración de la sesión',
		invalid_lang: 'Idioma no válido',
		invalid_start_view: 'Pantalla al abrir no válida',
		invalid_week_start: 'Inicio de semana no válido',
		invalid_timezone: 'Zona horaria no válida',
		pomo_work_range: 'El trabajo de Pomodoro debe estar entre 5 y 120 min',
		pomo_rest_range: 'El descanso de Pomodoro debe estar entre 1 y 30 min',
		pomo_cycles_range: 'Los ciclos deben estar entre 1 y 8'
	}
};

export type Dict = typeof es;

const en: Dict = {
	home: 'Home',
	settings: 'Settings',
	mainNav: 'Main navigation',
	myAccount: 'My account',
	running: ', running',
	paused: ', paused',
	logout: 'Sign out',
	loggedOut: 'Signed out',
	close: 'Close',
	access: 'Access',
	signIn: 'Sign in',
	signUp: 'Create account',
	name: 'Name',
	email: 'Email',
	password: 'Password',
	hello: (name) => `Hi, ${name}`,

	work: 'Work',
	rest: 'Break',
	workLower: 'work',
	restLower: 'break',
	cycles: 'Cycles',

	weekAria: 'Work this week',
	ofWork: 'of work',
	thisWeek: 'This week',
	recent: 'Recent history',
	showAll: (n) => `Show all (${n})`,
	showLess: 'Show less',
	pendingSync: 'Waiting to sync',
	notSynced: ' · not synced',
	noSessions: 'No sessions yet',
	start: 'Start',
	open: (mode) => `Open ${mode}`,
	launch: (mode) => `Start ${mode}`,
	pausedAt: (time) => `Paused · ${time}`,
	notYet: 'Not here yet',

	finishSave: 'Finish and save session',
	pairsToggle: 'Work and break pairs',
	pairs: 'Pairs',
	newPair: 'New pair',
	pause: (what) => `Pause ${what}`,
	resume: (what) => `Resume ${what}`,
	startPhase: (what) => `Start ${what}`,
	resetPhase: (what) => `Reset ${what}`,
	pairLabel: (w, r) => `Work ${w}, break ${r}`,
	deletePair: (w, r) => `Delete pair ${w} and ${r}`,
	delete: 'Delete',
	workMinutes: 'Work in minutes',
	restMinutes: 'Break in minutes',
	cancel: 'Cancel',
	savePair: 'Save pair',

	pomoTimer: 'Pomodoro timer',
	completed: 'Completed',
	cycleOf: (c, n) => `Cycle ${c} of ${n}`,
	resetPhaseBtn: 'Reset phase',
	pauseBtn: 'Pause',
	again: 'Start again',
	resumeBtn: 'Resume',
	begin: 'Start',
	finishPomo: 'Finish Pomodoro',
	skipToRest: 'Skip to break',
	skipToWork: 'Skip to work',
	pomoSettings: 'Settings',
	less: (what) => `Less ${what}`,
	more: (what) => `More ${what}`,
	cyclesLower: 'cycles',

	saved: (d) => `Saved: ${d} of work`,
	savedLocal: (d) => `Saved on this device: ${d}`,
	pomoDone: (d) => `Pomodoro completed: ${d} of work`,
	synced: (n) => (n === 1 ? '1 session synced' : `${n} sessions synced`),

	account: 'Account',
	saveName: 'Save name',
	saveEmail: 'Save email',
	change: 'Change',
	currentPassword: 'Current password',
	newPassword: 'New password',
	currentPh: 'Current',
	newPh: 'New',
	save: 'Save',
	noSession: 'Not signed in',
	logIn: 'Sign in',
	general: 'General',
	language: 'Language',
	languageSet: (l) => `Language: ${l}`,
	startView: 'Open on',
	willOpen: (v) => `Will open on ${v}`,
	weekStart: 'Week starts on',
	monday: 'Monday',
	sunday: 'Sunday',
	timeFormat: 'Time format',
	timers: 'Timers',
	showSeconds: 'Seconds in Flowtime',
	chainPhases: 'Chain Pomodoro phases',
	data: 'Data',
	history: 'History',
	sessions: (n) => (n === 1 ? '1 session' : `${n} sessions`),
	confirm: 'Confirm',
	clear: 'Clear',
	exported: (n) => `History exported: ${n === 1 ? '1 session' : `${n} sessions`}`,
	cleared: 'History cleared',
	nameUpdated: 'Name updated',
	emailUpdated: 'Email updated',
	passwordUpdated: 'Password updated',
	csvFile: 'flowtime-history.csv',
	csvHeader: ['mode', 'start', 'work_min'],

	today: 'Today',
	yesterday: 'Yesterday',
	weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
	initials: ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
	am: 'AM',
	pm: 'PM',

	errors: {
		generic: 'Something went wrong',
		network: 'Cannot reach the server',
		name_required: 'Enter your name',
		name_too_long: 'The name is too long',
		invalid_email: 'Invalid email',
		password_too_short: 'The password needs at least 6 characters',
		email_taken: 'There is already an account with that email',
		invalid_credentials: 'Wrong email or password',
		current_password_required: 'Enter your current password',
		new_password_too_short: 'The new password needs at least 6 characters',
		wrong_password: 'The current password is not correct',
		invalid_minutes: 'Minutes must be between 1 and 600',
		pair_select_other: 'To change pairs, select another one',
		pair_not_found: 'Pair not found',
		last_pair: 'The last pair cannot be deleted',
		not_found: 'Route not found',
		db_unavailable: 'Database unavailable',
		internal: 'Internal server error',
		json_required: 'The body must be JSON',
		invalid_json: 'Invalid data',
		unauthorized: 'Sign in to continue',
		session_expired: 'Your session has expired',
		invalid_id: 'Invalid identifier',
		invalid_limit: 'Invalid limit',
		invalid_mode: 'Invalid mode',
		missing_times: 'Start or end time is missing',
		end_before_start: 'The session ends before it starts',
		end_in_future: 'The session cannot end in the future',
		negative_values: 'Values cannot be negative',
		no_work: 'The session has no work time',
		time_exceeds_duration: 'The recorded time exceeds the session length',
		invalid_lang: 'Invalid language',
		invalid_start_view: 'Invalid start screen',
		invalid_week_start: 'Invalid week start',
		invalid_timezone: 'Invalid time zone',
		pomo_work_range: 'Pomodoro work must be between 5 and 120 min',
		pomo_rest_range: 'Pomodoro break must be between 1 and 30 min',
		pomo_cycles_range: 'Cycles must be between 1 and 8'
	}
};

const DICTS: Record<Lang, Dict> = { es, en };

/** Nombre de cada idioma en su propio idioma, para el selector. */
export const LANG_NAMES: Record<Lang, string> = { es: 'Español', en: 'English' };

/** Idioma del navegador: inglés si lo pide, español en cualquier otro caso. */
export function browserLang(): Lang {
	try {
		return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
	} catch {
		return 'es';
	}
}

/** Normaliza un valor guardado (p. ej. un 'pt' antiguo en localStorage) a un idioma válido. */
export const toLang = (v: unknown, fallback: Lang = 'es'): Lang => (v === 'es' || v === 'en' ? v : fallback);

class I18n {
	/** De dónde sale el idioma (los ajustes de la app, ver app.svelte.ts). */
	#source = $state<() => Lang>(() => 'es');
	lang = $derived(toLang(this.#source()));
	t = $derived(DICTS[this.lang]);

	use(source: () => Lang) {
		this.#source = source;
	}
}

export const i18n = new I18n();

/** Texto de un error para mostrarlo: traduce el código de la API si lo hay. */
export function errorText(e: unknown): string {
	const errs: Record<string, string> = i18n.t.errors;
	if (e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' && errs[e.code]) return errs[e.code];
	return errs.generic;
}
