<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from './Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { flow, pomo } from '#lib/state/timers.svelte.ts';
	import { PATHS, ui, type View } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	type Item = { view: View; label: string; icon: string };

	// Dos grupos: los módulos arriba y Configuración abajo, justo encima de Mi cuenta.
	const top: Item[] = $derived([
		{ view: 'home', label: t.home, icon: 'home' },
		{ view: 'flow', label: 'Flowtime', icon: 'flow' },
		{ view: 'pomo', label: 'Pomodoro', icon: 'pomo' }
	]);
	const bottom: Item[] = $derived([{ view: 'set', label: t.settings, icon: 'set' }]);

	const live = $derived({
		flow: { on: flow.live, run: !!flow.active },
		pomo: { on: pomo.live, run: pomo.running }
	});

	const isCurrent = (v: View) => page.url.pathname === PATHS[v];

	// Indicador de la sección activa: uno por grupo. Dentro del grupo de arriba se desliza entre
	// elementos (--i, transición CSS). Al pasar de un grupo a otro, el del grupo que se deja se
	// desvanece y el del grupo nuevo aparece ya en su sitio (clase "fade": sin deslizarse desde la
	// última posición en la que estuvo).
	const current = $derived(top.findIndex((it) => isCurrent(it.view)));
	const onSettings = $derived(isCurrent('set'));
	let prev = -1;
	let fade = $state(true);
	// Mientras está oculto, el indicador de arriba se queda en su última posición.
	let parked = $state(0);
	$effect.pre(() => {
		const c = current;
		fade = c >= 0 && prev < 0;
		if (c >= 0) parked = c;
		prev = c;
	});

	function account() {
		ui.menu = !ui.menu;
	}
</script>

{#snippet navItem(it: Item)}
	{const state = $derived(it.view === 'flow' || it.view === 'pomo' ? live[it.view] : null)}
	<button
		type="button"
		class="nav-item"
		title={it.label}
		aria-current={isCurrent(it.view) ? 'page' : undefined}
		onclick={() => goto(PATHS[it.view])}
	>
		<span class="tile">
			<Icon name={it.icon} />
			{#if state?.on}
				<span class={['live', state.run && 'run']}><span class="sr">{state.run ? t.running : t.paused}</span></span>
			{/if}
		</span>
		<span class="label">{it.label}</span>
	</button>
{/snippet}

<aside>
	<p class="brand">F<span class="label">lowtime</span></p>
	<nav aria-label={t.mainNav}>
		<div class="nav-group">
			<span class={['nav-ind', current < 0 && 'off', fade && 'fade']} aria-hidden="true" style:--i={parked}></span>
			{#each top as it (it.view)}
				{@render navItem(it)}
			{/each}
		</div>
		<div class="nav-group nav-end">
			<span class={['nav-ind', !onSettings && 'off', 'fade']} aria-hidden="true" style:--i="0"></span>
			{#each bottom as it (it.view)}
				{@render navItem(it)}
			{/each}
		</div>
	</nav>
	<button
		type="button"
		class={['account', app.user && 'on']}
		id="account-btn"
		title={t.myAccount}
		aria-haspopup="true"
		aria-controls="acct-menu"
		aria-expanded={ui.menu}
		onclick={account}
	>
		<span class="tile" aria-hidden="true">
			{#if app.user}{app.user.name[0]?.toUpperCase()}{:else}<Icon name="user" />{/if}
		</span>
		<span class="label">{t.myAccount}</span>
	</button>
</aside>
