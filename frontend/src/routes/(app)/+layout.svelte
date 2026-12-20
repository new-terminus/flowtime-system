<script lang="ts">
	// Vistas con sesión: barra lateral, relojes y avisos. El servidor ya ha comprobado la sesión
	// antes de servir la página (hooks.server.ts); si aun así no la hay (caducó entre medias),
	// se vuelve a Entrar.
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import AccountMenu from '#lib/components/AccountMenu.svelte';
	import Toasts from '#lib/components/Toasts.svelte';
	import { notify } from '#lib/notify.svelte.ts';
	import { app } from '#lib/state/app.svelte.ts';
	import { flow, nextDue, pomo, resetTimers, restoreTimers, tickTimers } from '#lib/state/timers.svelte.ts';
	import { claimLocal, pageUser } from '#lib/state/local.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { signInPath } from '#lib/routes.ts';

	let { children } = $props();

	onMount(() => {
		// El estado local es de una cuenta: si la página se sirvió para otra, se descarta antes de
		// restaurar los relojes (así no se ve ni un instante). Sin conexión no se sabe de quién es
		// la página guardada y se sigue con lo que haya.
		const uid = navigator.onLine ? pageUser() : null;
		if (uid !== null) claimLocal(uid);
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
		app.init().then((signedIn) => {
			if (!signedIn) return goto(signInPath(page.url.pathname + page.url.search), { replaceState: true });
			if (app.takeDiscarded()) {
				resetTimers();
				notify.forget();
			}
			notify.flush();
			pomo.syncLength();
		});
		return () => {
			clearInterval(id);
			document.removeEventListener('visibilitychange', onVisible);
		};
	});

	// Sin conexión se mantienen los límites guardados con la sesión.
	$effect(() => {
		const pair = app.selected;
		if (app.ready && pair && !flow.viewingOther && (app.user || !flow.live)) {
			const { id, work_min, rest_min } = pair;
			untrack(() => {
				flow.syncPair(id, work_min, rest_min);
				tickTimers();
			});
		}
	});

	// Temporizador exacto para el próximo aviso (fin de fase, descanso sugerido, recordatorio):
	// un setTimeout suelto llega a su hora aunque el intervalo de 250 ms vaya ralentizado con la
	// pestaña en segundo plano. Se reprograma cada vez que cambia el estado de los relojes.
	const due = $derived(nextDue());
	$effect(() => {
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
</script>

<div class="wrap">
	<div class="app">
		<Sidebar />
		<main>
			{@render children()}
		</main>
		<Toasts />
		{#if ui.menu && app.user}
			<AccountMenu />
		{/if}
	</div>
</div>
