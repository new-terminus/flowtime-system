// Rutas de la app y reglas de acceso, compartidas por el servidor (hooks.server.ts) y el
// navegador (páginas Entrar y Crear cuenta). Sin dependencias de Svelte para poder usarlas en
// los dos lados.

/** Ruta de cada vista de la app (todas requieren sesión). */
export const PATHS = { home: '/inicio', flow: '/flowtime', pomo: '/pomodoro', set: '/configuracion' } as const;

/** Páginas públicas de acceso: con sesión iniciada redirigen a la app. */
export const AUTH_PATHS = ['/entrar', '/registro'] as const;

const APP_PATHS: readonly string[] = Object.values(PATHS);

/** ¿Es una ruta de la app (o una subruta suya)? */
export function isAppPath(pathname: string): boolean {
	return APP_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

/** Ruta de "Pantalla al abrir" (start_view de los ajustes); Inicio si no es válida. */
export function startPath(view: unknown): string {
	return view === 'flow' || view === 'pomo' ? PATHS[view] : PATHS.home;
}

/**
 * Valida el parámetro `next` de Entrar y Crear cuenta. Solo admite rutas internas de la app
 * (nada de `//otro.sitio`, `https://…`, barras invertidas ni rutas públicas), para que no sirva
 * de redirección abierta. Devuelve la ruta normalizada o null.
 */
export function safeNext(raw: string | null | undefined): string | null {
	if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
	try {
		const base = 'http://flowtime.local';
		const u = new URL(raw, base);
		if (u.origin !== base || !isAppPath(u.pathname)) return null;
		return u.pathname + u.search + u.hash;
	} catch {
		return null;
	}
}

/** `/entrar?next=<ruta>` con la ruta legible (las barras sin codificar). */
export function signInPath(next: string): string {
	return `/entrar?next=${encodeURIComponent(next).replace(/%2F/gi, '/')}`;
}
