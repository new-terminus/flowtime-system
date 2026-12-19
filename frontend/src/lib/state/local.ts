// Estado local de usuario en este navegador (relojes en curso, sesiones pendientes de enviar,
// avisos ya dados y pantalla al abrir) y a qué cuenta pertenece. Todo va asociado al id del
// usuario (`flowtime.owner`): al entrar otra cuenta se descarta, y al cerrar sesión se borra.
// El idioma elegido sin sesión (`flowtime.lang`) no es de ninguna cuenta y se conserva.

export const KEYS = {
	timers: 'flowtime.timers',
	pending: 'flowtime.pending',
	alerts: 'flowtime.alerts',
	start: 'flowtime.start',
	owner: 'flowtime.owner'
} as const;

/** Claves con datos de la cuenta (todas menos el dueño). */
const USER_DATA = [KEYS.timers, KEYS.pending, KEYS.alerts, KEYS.start];

function get(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function drop(keys: readonly string[]) {
	try {
		for (const k of keys) localStorage.removeItem(k);
	} catch {
		/* almacenamiento bloqueado: se ignora */
	}
}

/**
 * Asocia el estado local a la cuenta `id`. Si lo guardado pertenece a otra cuenta (o a nadie
 * conocido), se descarta. Devuelve true si se ha descartado algo.
 */
export function claimLocal(id: number): boolean {
	const owner = get(KEYS.owner);
	const foreign = owner !== String(id) && USER_DATA.some((k) => get(k) !== null);
	if (owner !== String(id)) drop(USER_DATA);
	try {
		localStorage.setItem(KEYS.owner, String(id));
	} catch {
		/* se ignora */
	}
	return foreign;
}

/** Borra todo el estado local de usuario (al cerrar sesión). */
export function clearLocal() {
	drop([...USER_DATA, KEYS.owner]);
}

/**
 * Id de la cuenta con la que el servidor sirvió esta página (meta flowtime-user, ver
 * hooks.server.ts), o null si no se sabe (p. ej. la página base guardada para abrir sin
 * conexión).
 */
export function pageUser(): number | null {
	const v = document.querySelector<HTMLMetaElement>('meta[name="flowtime-user"]')?.content ?? '';
	return /^\d+$/.test(v) ? Number(v) : null;
}
