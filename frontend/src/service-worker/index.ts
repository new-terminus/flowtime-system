/// <reference lib="webworker" />
// Service worker de la PWA: guarda en caché la aplicación para abrirla sin conexión.
// La API (/api) nunca se guarda en caché. También abre la app al hacer clic en una notificación
// de fin de fase (las crea la página con registration.showNotification; no hay push).
import { self } from '$app/service-worker';
import { immutable, assets } from '$app/manifest';
import { version } from '$app/env';

const CACHE = `flowtime-${version}`;
const SHELL = '/';
const ASSETS = [...immutable, ...assets].map((f) => f.path);

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll([...ASSETS, SHELL]))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin || url.pathname.startsWith('/api')) return;

	// Archivos de la compilación y estáticos: primero la caché.
	if (ASSETS.includes(url.pathname)) {
		event.respondWith(caches.match(req).then((r) => r ?? fetch(req)));
		return;
	}
	// Páginas: primero la red; sin conexión, la página base de la app (es una SPA).
	if (req.mode === 'navigate') {
		event.respondWith(
			fetch(req).catch(async () => (await caches.match(SHELL)) ?? Response.error())
		);
	}
});

// Clic en una notificación: enfoca una pestaña de la app y le pide abrir el módulo (sin recargar,
// para no cortar la transición ni el estado); si no hay ninguna abierta, abre una nueva.
self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const url = typeof event.notification.data?.url === 'string' ? event.notification.data.url : '/';
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
			const client = list.find((c) => new URL(c.url).origin === self.location.origin);
			if (!client) return void (await self.clients.openWindow(url));
			await client.focus();
			client.postMessage({ type: 'open', url });
		})
	);
});
