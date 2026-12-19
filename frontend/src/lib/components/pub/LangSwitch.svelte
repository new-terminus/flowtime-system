<script lang="ts">
	// Selector es/en de las páginas sin sesión. El cambio es inmediato y se guarda en este
	// navegador; al crear la cuenta, ese idioma pasa a sus ajustes.
	import { app } from '#lib/state/app.svelte.ts';
	import { i18n, LANG_NAMES, LANGS } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);
</script>

<div class="seg lang-sw" role="group" aria-label={t.language}>
	{#each LANGS as l (l)}
		<button type="button" lang={l} aria-label={LANG_NAMES[l]} title={LANG_NAMES[l]} aria-pressed={i18n.lang === l} onclick={() => app.setGuestLang(l)}>
			{l.toUpperCase()}
		</button>
	{/each}
</div>
