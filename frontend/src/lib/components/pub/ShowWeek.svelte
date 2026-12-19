<script lang="ts">
	// Gráfico semanal de Inicio con datos fijos: mismas clases que la app (resumen, barras, días
	// futuros tenues) y el orden de los días según el inicio de semana.
	import { durMin } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';
	import { WEEK } from './sample.ts';

	let { weekStart = 'mon' }: { weekStart?: 'mon' | 'sun' } = $props();

	const t = $derived(i18n.t);
	const days = $derived.by(() => {
		const shift = weekStart === 'mon' ? 1 : 0;
		const todayPos = (WEEK.today - shift + 7) % 7;
		return Array.from({ length: 7 }, (_, i) => {
			const wd = (i + shift) % 7;
			return { wd, min: WEEK.minutes[wd], today: i === todayPos, future: i > todayPos };
		});
	});
	const total = $derived(days.filter((d) => !d.future).reduce((a, d) => a + d.min, 0));
	const max = Math.max(...WEEK.minutes);
</script>

<div class="week">
	<p class="summary"><strong>{durMin(total)}</strong><span>{t.ofWork} · {t.thisWeek}</span></p>
	<div class="bars">
		{#each days as d (d.wd)}
			<span class={['bcol', d.today && 'today', d.future && 'future']}>
				<span class="bar-area">
					{#if !d.future}<i class={{ zero: !d.min }} style:height="{d.min ? (d.min / max) * 100 : 0}%"></i>{/if}
				</span>
				<span class="blabel">{d.today ? t.today : t.initials[d.wd]}</span>
			</span>
		{/each}
	</div>
</div>
