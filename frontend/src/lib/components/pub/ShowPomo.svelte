<script lang="ts">
	// Anillo de Pomodoro como en la app (marcas del dial, cuenta atrás y ciclos) con datos fijos.
	import Icon from '#lib/components/Icon.svelte';
	import { durMin, MIN, mmss } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';
	import { POMO } from './sample.ts';

	let { bar = true }: { bar?: boolean } = $props();

	const t = $derived(i18n.t);
	const ticks = Array.from({ length: 60 }, (_, i) => {
		const a = (i / 60) * 2 * Math.PI;
		const major = i % 5 === 0;
		const r1 = major ? 54 : 55.5;
		return { major, x1: 60 + r1 * Math.cos(a), y1: 60 + r1 * Math.sin(a), x2: 60 + 58 * Math.cos(a), y2: 60 + 58 * Math.sin(a) };
	});
	const len = POMO.work * MIN;
	const frac = 1 - POMO.left / len;
	const cur = (POMO.cycle - 1) * 2;
	const segs = Array.from({ length: POMO.cycles * 2 - 1 }, (_, i) => ({
		rest: i % 2 === 1,
		flex: i % 2 ? POMO.rest : POMO.work,
		width: i < cur ? 100 : i > cur ? 0 : frac * 100
	}));
</script>

<div class="stage on">
	<div class="clock-head">
		<p class="phase"><Icon name="work" /><span>{t.work}</span></p>
		<span class="guide">{durMin(POMO.work)}</span>
	</div>
	<div class="pdial">
		<svg viewBox="0 0 120 120">
			{#each ticks as k, i (i)}
				<line class={['tick', k.major && 'major']} x1={k.x1} y1={k.y1} x2={k.x2} y2={k.y2} />
			{/each}
		</svg>
		<svg>
			<circle class="track" cx="50%" cy="50%" />
			<circle class="arc" cx="50%" cy="50%" pathLength="100" stroke-dasharray="100" style:stroke-dashoffset={100 * (1 - frac)} />
		</svg>
		<div class="pread">
			<p class="ptime">{mmss(POMO.left)}</p>
			<p class="pcycle">
				{#each { length: POMO.cycles } as _, i (i)}
					<i class={{ done: i < POMO.cycle - 1, cur: i === POMO.cycle - 1 }}></i>
				{/each}
			</p>
		</div>
	</div>
	{#if bar}
		<div class="bar">
			{#each segs as s, i (i)}
				<span class={{ r: s.rest }} style:flex={s.flex}><i style:width="{s.width}%"></i></span>
			{/each}
		</div>
	{/if}
</div>
