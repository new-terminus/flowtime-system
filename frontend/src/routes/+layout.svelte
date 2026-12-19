<script lang="ts">
	import '../app.css';
	import { onMount, tick } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import Sprite from '#lib/components/Sprite.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import AuthDialog from '#lib/components/AuthDialog.svelte';
	import AccountMenu from '#lib/components/AccountMenu.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { pomo, restoreTimers, tickTimers } from '#lib/state/timers.svelte.ts';
	import { PATHS, ui } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	let { children } = $props();
	let first = true;

	onMount(() => {
		restoreTimers();
		tickTimers();
		const id = setInterval(tickTimers, 250);
		requestAnimationFrame(() => document.body.classList.add('ready'));
		app.init().then(() => {
			pomo.syncLength();
			// "Pantalla al abrir": solo al cargar la app en la raíz.
			if (page.url.pathname === '/' && app.settings.start_view !== 'home') {
				goto(PATHS[app.settings.start_view], { replaceState: true });
			}
		});
		return () => clearInterval(id);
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

<Sprite />
<div class="wrap">
	<div class="app">
		<Sidebar />
		<main>
			{@render children()}
		</main>
		<p class={['toast', app.toastShow && 'show']} role="status" aria-live="polite">{app.toastMsg}</p>
		<AuthDialog />
		{#if ui.menu && app.user}
			<AccountMenu />
		{/if}
	</div>
</div>
