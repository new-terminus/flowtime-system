import type { Handle } from '@sveltejs/kit/hooks';
import { BACKEND_URL } from '$app/env/private';

// Cabeceras que no deben reenviarse entre saltos.
const HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host', 'content-length'];

/**
 * Reenvía /api/* al backend en Go. Así el navegador habla siempre con el mismo origen
 * y la cookie de sesión (httpOnly, SameSite=Lax) funciona sin CORS ni nginx.
 */
export const handle: Handle = async ({ event, resolve }) => {
	const { pathname, search } = event.url;
	if (pathname !== '/api' && !pathname.startsWith('/api/')) return resolve(event);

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
};
