<script lang="ts">
	// Un reloj de Flowtime como en la app (mismas clases: tarjeta, anillo, cifra y botones), con
	// datos fijos. Es decorativo: sin botones reales ni foco.
	import Icon from '#lib/components/Icon.svelte';
	import { durMin, hms, MIN } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	let { phase, ms, goal, on = false, actions = true }: { phase: 'work' | 'rest'; ms: number; goal: number; on?: boolean; actions?: boolean } =
		$props();

	const t = $derived(i18n.t);
	const offset = $derived(100 * Math.min(1, ms / (goal * MIN)));
</script>

<div class={['clock', phase, on && 'on']}>
	<div class="clock-head">
		<p class="phase"><Icon name={phase} />{phase === 'work' ? t.work : t.rest}</p>
		<span class="guide">{durMin(goal)}</span>
	</div>
	<div class="dial">
		<svg>
			<circle class="track" cx="50%" cy="50%" />
			<circle class="arc" cx="50%" cy="50%" pathLength="100" stroke-dasharray="100" style:stroke-dashoffset={offset} />
		</svg>
		<p class="time">{hms(Math.max(0, goal * MIN - ms))}</p>
	</div>
	{#if actions}
		<div class={['actions', on && 'on']}>
			<span class="ib round"><Icon name="reset" /></span>
			<span class="play"><Icon name="play" class="p-play" /><Icon name="pause" class="p-pause" /></span>
		</div>
	{/if}
</div>
