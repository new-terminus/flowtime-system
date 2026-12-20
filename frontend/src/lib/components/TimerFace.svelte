<script lang="ts">
	import type { Snippet } from 'svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import type { Settings } from '#lib/api.ts';
	import { MIN, hms, mmss } from '#lib/format.ts';
	import FlipCard from '#lib/components/FlipCard.svelte';

	let { ms, offset, countdown = false, preview, children }: {
		ms: number;
		offset: number;
		countdown?: boolean;
		preview?: Settings['clock_style'];
		children?: Snippet;
	} = $props();

	const face = $derived(preview ?? app.settings.clock_style);
	const reading = $derived(countdown ? mmss(ms) : hms(ms, app.settings.show_seconds));
	// Las horas se añaden al cumplir una hora o cuando se ocultan los segundos.
	const cards = $derived(reading.split(':').slice(!countdown && app.settings.show_seconds && reading.startsWith('00:') ? 1 : 0));
	const seconds = $derived(Math.ceil(ms / 1000));
	const ticks = Array.from({ length: 60 }, (_, i) => i);
</script>

<div class={[countdown ? 'pdial' : 'dial', face]}>
	{#if face === 'flip'}
		<div class="flip-row" aria-hidden="true">
			{#each cards as value, i (cards.length - i)}
				<FlipCard value={value.padStart(2, '0')} />
			{/each}
		</div>
	{:else if face === 'digital'}
		<div class="meter" aria-hidden="true"><span style:width={100 - offset + '%'}></span></div>
	{:else}
		{#if face === 'circular' && countdown}
			<svg viewBox="0 0 120 120" aria-hidden="true">
				{#each ticks as i (i)}
					<line class={['tick', i % 5 === 0 && 'major']} transform="rotate({i * 6} 60 60)" x1={i % 5 === 0 ? 114 : 115.5} y1="60" x2="118" y2="60" />
				{/each}
			</svg>
		{/if}
		<svg aria-hidden="true">
			<circle class="track" cx="50%" cy="50%" />
			<circle class="arc" cx="50%" cy="50%" pathLength="100" stroke-dasharray="100" style:stroke-dashoffset={offset} />
		</svg>
		{#if face === 'analog'}
			<svg class="hands" viewBox="0 0 120 120" aria-hidden="true">
				{#each ticks as i (i)}
					<line class={['mark', i % 5 === 0 && 'major']} transform="rotate({i * 6} 60 60)" x1="60" y1="7" x2="60" y2={i % 5 === 0 ? 12 : 9} />
				{/each}
				<text x="60" y="22">60</text>
				<text x="101" y="63">15</text>
				<text x="60" y="104">30</text>
				<text x="19" y="63">45</text>
				<!-- Escala de cronómetro: una vuelta por hora y otra por minuto. -->
				<path d="M60 65V27" transform="rotate({ms / MIN * 6} 60 60)" stroke="#efe9fb" stroke-width="3" />
				{#if countdown || app.settings.show_seconds}
					<path d="M60 69V12" transform="rotate({seconds * 6} 60 60)" stroke="var(--c)" stroke-width="1.3" />
				{/if}
				<circle cx="60" cy="60" r="3" fill="var(--c)" />
				<circle cx="60" cy="60" r="1.2" fill="#17121e" />
			</svg>
		{/if}
	{/if}
	{#if countdown}
		<div class="pread">
			<p class={['ptime', face === 'flip' && 'sr']} role="timer">{reading}</p>
			{@render children?.()}
		</div>
	{:else}
		<p class={['time', face === 'flip' && 'sr']} role="timer">{reading}</p>
	{/if}
</div>
