<script lang="ts">
	// Cabecera de las páginas sin sesión: logo (vuelve a la presentación), idioma y, en la
	// presentación, Entrar y Crear cuenta.
	import Icon from '#lib/components/Icon.svelte';
	import LangSwitch from './LangSwitch.svelte';
	import { i18n } from '#lib/i18n.svelte.ts';

	let { actions = false }: { actions?: boolean } = $props();
	const t = $derived(i18n.t);
</script>

<header class="pub-head">
	<div class="pub-bar">
		<a class="pub-logo" href="/" aria-label={t.backHome}>
			<span class="logo-mark" aria-hidden="true"><Icon name="flow" /></span>
			<span aria-hidden="true">Flowtime</span>
		</a>
		<div class="pub-actions">
			<LangSwitch />
			{#if actions}
				<a class="btn" href="/entrar" id="cta-signin">{t.signIn}</a>
				<a class="btn primary" href="/registro" id="cta-signup">{t.signUp}</a>
			{/if}
		</div>
	</div>
</header>
