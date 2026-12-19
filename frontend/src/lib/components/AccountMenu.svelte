<script lang="ts">
	// Menú de Mi cuenta: quién ha entrado y Cerrar sesión (la única acción).
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Icon from './Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { resetTimers, saveLiveTimers } from '#lib/state/timers.svelte.ts';
	import { notify } from '#lib/notify.svelte.ts';
	import { clearLocal } from '#lib/state/local.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	let logoutBtn = $state<HTMLButtonElement>();

	onMount(() => {
		logoutBtn?.focus();
		const onClick = (e: MouseEvent) => {
			if (!(e.target as Element).closest('#acct-menu,#account-btn')) ui.menu = false;
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				ui.menu = false;
				document.getElementById('account-btn')?.focus();
			}
		};
		document.addEventListener('click', onClick);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('click', onClick);
			document.removeEventListener('keydown', onKey);
		};
	});

	// Guarda en la cuenta lo que esté en curso, sube lo pendiente, cierra la sesión en el
	// servidor, borra el estado local de usuario y vuelve a la presentación.
	async function logout() {
		ui.menu = false;
		await saveLiveTimers();
		await app.logout();
		await goto('/', { replaceState: true });
		// Ya fuera de la app (sus efectos ya no escriben en localStorage): relojes a cero y ni
		// rastro del estado local de esta cuenta.
		resetTimers();
		notify.forget();
		clearLocal();
		app.toast(() => i18n.t.loggedOut);
	}
</script>

{#if app.user}
	<div class="menu" id="acct-menu" aria-label={t.myAccount} role="group">
		<div class="menu-head">
			<span class="avatar" aria-hidden="true">{app.user.name[0]?.toUpperCase()}</span>
			<div class="who">
				<p>{app.user.name}</p>
				<p class="muted">{app.user.email}</p>
			</div>
		</div>
		<button type="button" class="mi" id="logout" bind:this={logoutBtn} onclick={logout}>
			<Icon name="out" /><span class="lbl">{t.logout}</span>
		</button>
	</div>
{/if}
