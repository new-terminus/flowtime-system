<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from './Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { flow, pomo } from '#lib/state/timers.svelte.ts';
	import { PATHS, ui, type View } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	const items: { view: View; label: string; icon: string }[] = $derived([
		{ view: 'home', label: t.home, icon: 'home' },
		{ view: 'flow', label: 'Flowtime', icon: 'flow' },
		{ view: 'pomo', label: 'Pomodoro', icon: 'pomo' },
		{ view: 'set', label: t.settings, icon: 'set' }
	]);

	const live = $derived({
		flow: { on: flow.live, run: !!flow.active },
		pomo: { on: pomo.live, run: pomo.running }
	});

	// Posición del indicador de la sección activa (se desliza con una transición CSS).
	const current = $derived(items.findIndex((it) => page.url.pathname === PATHS[it.view]));

	function account() {
		if (app.user) ui.menu = !ui.menu;
		else ui.auth = true;
	}
</script>

<aside>
	<p class="brand">F<span class="label">lowtime</span></p>
	<nav aria-label={t.mainNav}>
		<span class="nav-ind" aria-hidden="true" hidden={current < 0} style:--i={Math.max(0, current)}></span>
		{#each items as it (it.view)}
			{const state = $derived(it.view === 'flow' || it.view === 'pomo' ? live[it.view] : null)}
			<button
				type="button"
				class="nav-item"
				title={it.label}
				aria-current={page.url.pathname === PATHS[it.view] ? 'page' : undefined}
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
		{/each}
	</nav>
	<button
		type="button"
		class={['account', app.user && 'on']}
		id="account-btn"
		title={t.myAccount}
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
