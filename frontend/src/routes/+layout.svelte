<script lang="ts">
	import '@fontsource-variable/geist';
	// Geist va autoalojada (sin CDN, funciona sin conexión); se precarga el tramo latino.
	import geistLatin from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url';
	import '../app.css';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, goto, onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import Sprite from '#lib/components/Sprite.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import AuthDialog from '#lib/components/AuthDialog.svelte';
	import AccountMenu from '#lib/components/AccountMenu.svelte';
	import Toasts from '#lib/components/Toasts.svelte';
	import { notify } from '#lib/notify.svelte.ts';
	import { app } from '#lib/state/app.svelte.ts';
	import { nextDue, pomo, restoreTimers, tickTimers } from '#lib/state/timers.svelte.ts';
	import { PATHS, ui } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	let { children } = $props();
	let first = true;

	onMount(() => {
		notify.init();
		restoreTimers();
		tickTimers();
		const id = setInterval(tickTimers, 250);
		// Al volver a la pestaña se comprueba el fin de fase en el acto (en segundo plano los
		// intervalos se ralentizan). Los avisos ya dados no se repiten: llevan una clave.
		const onVisible = () => {
			if (document.visibilityState === 'visible') {
				tickTimers();
				notify.refreshPermission();
			}
		};
		document.addEventListener('visibilitychange', onVisible);
		requestAnimationFrame(() => document.body.classList.add('ready'));
		if (!document.startViewTransition) document.documentElement.classList.add('no-vt');
		app.init().then(() => {
			notify.flush();
			pomo.syncLength();
			// "Pantalla al abrir": solo al cargar la app en la raíz.
			if (page.url.pathname === '/' && app.settings.start_view !== 'home') {
				goto(PATHS[app.settings.start_view], { replaceState: true });
			}
		});
		return () => {
			clearInterval(id);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	// Temporizador exacto para el próximo aviso (fin de fase, descanso sugerido, recordatorio):
	// un setTimeout suelto llega a su hora aunque el intervalo de 250 ms vaya ralentizado con la
	// pestaña en segundo plano. Se reprograma cada vez que cambia el estado de los relojes.
	$effect(() => {
		const due = nextDue();
		if (!due) return;
		const id = setTimeout(tickTimers, Math.max(0, due - Date.now()) + 30);
		return () => clearTimeout(id);
	});

	// Si cambian los minutos de Pomodoro (ajustes o cuenta nueva), ajusta la fase en espera.
	$effect(() => {
		void app.settings.pomo_work_min;
		void app.settings.pomo_rest_min;
		pomo.syncLength();
	});

	// <html lang> sigue al idioma de la interfaz.
	$effect(() => {
		document.documentElement.lang = i18n.lang;
	});

	// Cambio de vista suave: con View Transitions se funde y desplaza solo el contenido (ver
	// app.css). Sin soporte, .view entra con una animación CSS (clase no-vt). Con
	// "reducir movimiento" el cambio es inmediato. Los relojes no se tocan: su estado es global y
	// se calcula a partir de marcas de tiempo, así que siguen igual tras el cambio.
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
<div class="wrap">
	<div class="app">
		<Sidebar />
		<main>
			{@render children()}
		</main>
		<Toasts />
		<AuthDialog />
		{#if ui.menu && app.user}
			<AccountMenu />
		{/if}
	</div>
</div>
