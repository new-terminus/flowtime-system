import type { Handle } from '@sveltejs/kit/hooks';
import type { RequestEvent } from '@sveltejs/kit';
import { BACKEND_URL } from '$app/env/private';
import { AUTH_PATHS, isAppPath, safeNext, signInPath, startPath } from '#lib/routes.ts';

// Cabeceras que no deben reenviarse entre saltos.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length'];
const SESSION_COOKIE = 'flowtime_session';

/** Reenvía /api/* al backend en Go: mismo origen, sin CORS ni nginx. */
async function proxy(event: RequestEvent): Promise<Response> {
	const { pathname, search } = event.url;
	const target = new URL(pathname + search, BACKEND_URL);
	const headers = new Headers(event.request.headers);
	for (const h of HOP) headers.delete(h);
	headers.set('x-forwarded-for', event.getClientAddress());
	headers.set('x-forwarded-proto', event.url.protocol.replace(':', ''));

	const method = event.request.method;
	const body = method === 'GET' || method === 'HEAD' ? undefined : await event.request.arrayBuffer();

	let res: Response;
	try {
		res = await fetch(target, { method, headers, body, redirect: 'manual' });
	} catch {
		return Response.json({ error: 'No se pudo contactar con el servidor' }, { status: 502 });
	}
	const out = new Headers(res.headers);
	// fetch ya descomprime el cuerpo
	out.delete('content-encoding');
	out.delete('content-length');
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

type Session<T> = { state: 'in'; data: T } | { state: 'out' } | { state: 'unknown' };

/**
 * Comprueba la sesión con el backend (GET a `path` con la cookie del navegador): /api/me para
 * saber de quién es la página y /api/settings para la "Pantalla al abrir". Si no hay cookie, ni
 * se pregunta. Si el backend no responde, el estado es "desconocido" y la página se sirve sin
 * redirigir: la app lo resuelve en el navegador.
 */
async function session<T>(event: RequestEvent, path: string): Promise<Session<T>> {
	const cookie = event.request.headers.get('cookie');
	if (!cookie || !event.cookies.get(SESSION_COOKIE)) return { state: 'out' };
	try {
		const res = await fetch(new URL(path, BACKEND_URL), { headers: { cookie, accept: 'application/json' } });
		if (res.status === 401) return { state: 'out' };
		if (!res.ok) return { state: 'unknown' };
		return { state: 'in', data: (await res.json()) as T };
	} catch {
		return { state: 'unknown' };
	}
}

/** Escribe en <meta name="flowtime-user"> el id de la cuenta (vacío si no se sabe). La app lo
 *  usa para descartar el estado local de otra cuenta antes de restaurar los relojes. */
const withUser = (id: number | null) => ({
	transformPageChunk: ({ html }: { html: string }) => html.replace('%flowtime.user%', id === null ? '' : String(id))
});

const redirect = (location: string) => new Response(null, { status: 302, headers: { location, 'cache-control': 'no-store' } });

/**
 * Además del proxy, decide en el servidor qué ve cada quien antes de enviar la página (así no
 * parpadea la vista equivocada):
 * - sin sesión, las rutas de la app redirigen a /entrar?next=<ruta>;
 * - con sesión, / lleva a la "Pantalla al abrir" y /entrar y /registro, a `next` (si es una
 *   ruta interna de la app) o a esa misma pantalla.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const { pathname, search, searchParams } = event.url;
	if (pathname === '/api' || pathname.startsWith('/api/')) return proxy(event);

	const method = event.request.method;
	if ((method === 'GET' || method === 'HEAD') && !event.isDataRequest) {
		const app = isAppPath(pathname);
		const pub = pathname === '/' || (AUTH_PATHS as readonly string[]).includes(pathname);
		if (app) {
			const s = await session<{ id: number }>(event, '/api/me');
			if (s.state === 'out') return redirect(signInPath(pathname + search));
			return resolve(event, withUser(s.state === 'in' ? s.data.id : null));
		}
		if (pub) {
			const s = await session<{ start_view?: string }>(event, '/api/settings');
			if (s.state === 'in') {
				const start = startPath(s.data.start_view);
				return redirect(pathname === '/' ? start : (safeNext(searchParams.get('next')) ?? start));
			}
		}
	}
	return resolve(event, withUser(null));
};
