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

type Session = { state: 'in'; start: string } | { state: 'out' } | { state: 'unknown' };

/**
 * Comprueba la sesión con el backend (GET /api/settings con la cookie del navegador). Si no hay
 * cookie, ni se pregunta. Si el backend no responde, el estado es "desconocido" y la página se
 * sirve sin redirigir: la app lo resuelve en el navegador.
 */
async function session(event: RequestEvent): Promise<Session> {
	const cookie = event.request.headers.get('cookie');
	if (!cookie || !event.cookies.get(SESSION_COOKIE)) return { state: 'out' };
	try {
		const res = await fetch(new URL('/api/settings', BACKEND_URL), { headers: { cookie, accept: 'application/json' } });
		if (res.status === 401) return { state: 'out' };
		if (!res.ok) return { state: 'unknown' };
		const s = (await res.json()) as { start_view?: string };
		return { state: 'in', start: startPath(s.start_view) };
	} catch {
		return { state: 'unknown' };
	}
}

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
		if (app || pub) {
			const s = await session(event);
			if (app && s.state === 'out') return redirect(signInPath(pathname + search));
			if (pub && s.state === 'in') {
				return redirect(pathname === '/' ? s.start : (safeNext(searchParams.get('next')) ?? s.start));
			}
		}
	}
	return resolve(event);
};
