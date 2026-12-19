<script lang="ts">
	// Raíz común a la presentación, Entrar, Crear cuenta y la app: fuente, estilos, iconos,
	// idioma de <html> y el cambio de vista suave.
	import '@fontsource-variable/geist';
	// Geist va autoalojada (sin CDN, funciona sin conexión); se precarga el tramo latino.
	import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
	import '../app.css';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, onNavigate } from '$app/navigation';
	import Sprite from '#lib/components/Sprite.svelte';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';
	// Importar el estado conecta el idioma de la interfaz con los ajustes (i18n.use).
	import '#lib/state/app.svelte.ts';

	let { children } = $props();
	let first = true;

	onMount(() => {
		requestAnimationFrame(() => document.body.classList.add('ready'));
		if (!document.startViewTransition) document.documentElement.classList.add('no-vt');
	});

	// <html lang> sigue al idioma de la interfaz.
	$effect(() => {
		document.documentElement.lang = i18n.lang;
	});

	// Cambio de vista suave: con View Transitions se funde y desplaza solo el contenido (la parte
	// con view-transition-name, ver app.css). Sin soporte, entra con una animación CSS (clase
	// no-vt). Con "reducir movimiento" el cambio es inmediato. Los relojes no se tocan: su estado
	// es global y se calcula a partir de marcas de tiempo, así que siguen igual tras el cambio.
	onNavigate((navigation) => {
		if (!document.startViewTransition || navigation.from?.url.pathname === navigation.to?.url.pathname) return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// Como la maqueta: al cambiar de vista, el foco va al título.
	afterNavigate(async () => {
		if (first) {
			first = false;
			return;
		}
		ui.menu = false;
		await tick();
		document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true });
	});
</script>

<svelte:head>
	<link rel="preload" href={geistLatin} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

<Sprite />
{@render children()}
