<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { pomo } from '#lib/state/timers.svelte.ts';
	import { durMin, MIN, mmss } from '#lib/format.ts';
	import type { Settings } from '#lib/api.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	const LIM = { work: [5, 120], rest: [1, 30], cycles: [1, 8] } as const;
	type K = keyof typeof LIM;
	const FIELD: Record<K, keyof Settings> = { work: 'pomo_work_min', rest: 'pomo_rest_min', cycles: 'pomo_cycles' };
	const LBL: Record<K, string> = $derived({ work: t.work, rest: t.rest, cycles: t.cycles });
	const LOW: Record<K, string> = $derived({ work: t.workLower, rest: t.restLower, cycles: t.cyclesLower });
	const ICON: Record<K, string> = { work: 'work', rest: 'rest', cycles: 'cycle' };

	// Marcas del dial (60, una mayor cada 5).
	const ticks = Array.from({ length: 60 }, (_, i) => {
		const a = (i / 60) * 2 * Math.PI;
		const major = i % 5 === 0;
		const r1 = major ? 54 : 55.5;
		const r2 = 58;
		return { major, x1: 60 + r1 * Math.cos(a), y1: 60 + r1 * Math.sin(a), x2: 60 + r2 * Math.cos(a), y2: 60 + r2 * Math.sin(a) };
	});

	let playBtn = $state<HTMLButtonElement>();

	const n = $derived(app.settings.pomo_cycles);
	const left = $derived(pomo.leftAt());
	const frac = $derived(pomo.len ? 1 - left / pomo.len : 0);
	const cur = $derived((pomo.cycle - 1) * 2 + (pomo.phase === 'rest' ? 1 : 0));
	const playLabel = $derived(pomo.running ? t.pauseBtn : pomo.done ? t.again : pomo.start ? t.resumeBtn : t.begin);
	const skipLabel = $derived(
		pomo.phase === 'work' && pomo.cycle >= n ? t.finishPomo : pomo.phase === 'work' ? t.skipToRest : t.skipToWork
	);
	// Segmentos de la barra inferior: trabajo y descanso alternos.
	const segs = $derived(
		Array.from({ length: n * 2 - 1 }, (_, i) => ({
			rest: i % 2 === 1,
			flex: i % 2 ? app.settings.pomo_rest_min : app.settings.pomo_work_min,
			width: pomo.done || i < cur ? 100 : i > cur ? 0 : frac * 100
		}))
	);

	const value = (k: K) => app.settings[FIELD[k]] as number;
	const stepOf = (k: K, v: number, d: number) => (k === 'work' ? 5 : k === 'rest' ? ((d > 0 ? v < 5 : v <= 5) ? 1 : 5) : 1);
	const minOf = (k: K) => (k === 'cycles' && pomo.start && !pomo.done ? Math.max(LIM.cycles[0], pomo.cycle) : LIM[k][0]);

	async function step(k: K, d: number) {
		const v = value(k);
		const nv = Math.min(LIM[k][1], Math.max(minOf(k), v + d * stepOf(k, v, d)));
		if (nv === v) return;
		await app.updateSettings({ [FIELD[k]]: nv });
		pomo.syncLength();
	}

	async function finish() {
		await pomo.finish();
		playBtn?.focus();
	}
</script>

<section class="view" aria-labelledby="h-pomo">
	<header class="top">
		<h1 id="h-pomo" tabindex="-1">Pomodoro</h1>
		<div class="tools">
			{#if pomo.start && !pomo.done}
				<button type="button" class="ib" aria-label={t.finishSave} title={t.finishSave} onclick={finish}>
					<Icon name="stop" />
				</button>
			{/if}
		</div>
	</header>
	<div class="pomo">
		<section
			class={['stage', pomo.phase === 'rest' && !pomo.done && 'rest', pomo.running && 'on', pomo.done && 'done']}
			aria-label={t.pomoTimer}
		>
			<div class="clock-head">
				<p class="phase">
					<Icon name={pomo.done ? 'check' : pomo.phase} /><span>{pomo.done ? t.completed : pomo.phase === 'work' ? t.work : t.rest}</span>
				</p>
				<span class="guide">{durMin(Math.round(pomo.len / MIN))}</span>
			</div>
			<div class="pdial">
				<svg viewBox="0 0 120 120" aria-hidden="true">
					{#each ticks as t, i (i)}
						<line class={['tick', t.major && 'major']} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} />
					{/each}
				</svg>
				<svg aria-hidden="true">
					<circle class="track" cx="50%" cy="50%" />
					<circle class="arc" cx="50%" cy="50%" pathLength="100" stroke-dasharray="100" style:stroke-dashoffset={pomo.done ? 0 : 100 * (1 - left / pomo.len)} />
				</svg>
				<div class="pread">
					<p class="ptime" role="timer">{mmss(left)}</p>
					<p class="pcycle" aria-label={t.cycleOf(Math.min(pomo.cycle, n), n)}>
						{#each { length: n } as _, i (i)}
							<i class={{ done: pomo.done || i < pomo.cycle - 1, cur: !pomo.done && i === pomo.cycle - 1 }}></i>
						{/each}
					</p>
				</div>
			</div>
			<div class="actions">
				<button type="button" class="ib round" aria-label={t.resetPhaseBtn} title={t.resetPhaseBtn} onclick={() => pomo.reset()}>
					<Icon name="reset" />
				</button>
				<button type="button" class="play" aria-label={playLabel} title={playLabel} bind:this={playBtn} onclick={() => pomo.play()}>
					<Icon name="play" class="p-play" /><Icon name="pause" class="p-pause" />
				</button>
				<button type="button" class="ib round" aria-label={skipLabel} title={skipLabel} disabled={pomo.done} onclick={() => pomo.next(false)}>
					<Icon name="skip" />
				</button>
			</div>
			<div class="bar" aria-hidden="true">
				{#each segs as s, i (i)}
					<span class={{ r: s.rest }} style:flex={s.flex}><i style:width="{s.width}%"></i></span>
				{/each}
			</div>
		</section>
		<section class="psettings" aria-labelledby="ps-h">
			<div class="panel-head"><h2 id="ps-h">{t.pomoSettings}</h2></div>
			{#each ['work', 'rest', 'cycles'] as const as k (k)}
				{const v = $derived(value(k))}
				<div class={['step', k === 'rest' && 'r', k === 'cycles' && 'c']}>
					<Icon name={ICON[k]} />
					<output aria-live="polite" aria-label="{LBL[k]}: {k === 'cycles' ? v : durMin(v)}">{k === 'cycles' ? `× ${v}` : durMin(v)}</output>
					<button
						type="button"
						class="ib"
						aria-label={t.less(LOW[k])}
						title={t.less(LOW[k])}
						disabled={v <= minOf(k)}
						onclick={() => step(k, -1)}><Icon name="minus" /></button
					>
					<button
						type="button"
						class="ib"
						aria-label={t.more(LOW[k])}
						title={t.more(LOW[k])}
						disabled={v >= LIM[k][1]}
						onclick={() => step(k, 1)}><Icon name="plus" /></button
					>
				</div>
			{/each}
		</section>
	</div>
</section>
