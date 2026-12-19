<script lang="ts">
	// Pila única de avisos (ver toasts.svelte.ts). Dos regiones vivas en la misma pila: el fin de
	// fase se anuncia con aria-live="assertive" y el resto con "polite". Solo los de fin de fase
	// (con acciones) reciben clics; los demás dejan pasar el puntero, como un aviso pasajero.
	import Icon from './Icon.svelte';
	import { text, toasts, type Toast } from '#lib/state/toasts.svelte.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);
	const urgent = $derived(toasts.list.filter((x) => x.live === 'assertive'));
	const polite = $derived(toasts.list.filter((x) => x.live === 'polite'));
</script>

{#snippet item(x: Toast)}
	<li
		class={['toast', x.kind]}
		onpointerenter={() => toasts.hold(x.id)}
		onpointerleave={() => toasts.release(x.id)}
		onfocusin={() => toasts.hold(x.id)}
		onfocusout={() => toasts.release(x.id)}
	>
		<span class="toast-ic"><Icon name={x.icon} /></span>
		<p class="toast-msg">
			{#if x.title}<strong>{text(x.title)}</strong>{/if}
			<span>{text(x.msg)}</span>
		</p>
		{#if x.actions.length}
			<span class="toast-acts">
				{#each x.actions as a, i (i)}
					<button type="button" class={['btn', a.primary && 'primary']} onclick={() => toasts.run(x, a)}>{text(a.label)}</button>
				{/each}
			</span>
		{/if}
		{#if x.kind === 'phase'}
			<button type="button" class="ib toast-x" aria-label={t.close} title={t.close} onclick={() => toasts.close(x.id)}><Icon name="x" /></button>
		{/if}
	</li>
{/snippet}

<section class="toasts" aria-label={t.notices}>
	<ol aria-live="assertive" aria-relevant="additions">
		{#each urgent as x (x.id)}{@render item(x)}{/each}
	</ol>
	<ol aria-live="polite" aria-relevant="additions">
		{#each polite as x (x.id)}{@render item(x)}{/each}
	</ol>
</section>
