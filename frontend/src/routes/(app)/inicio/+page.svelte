<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import Tile from '#lib/components/Tile.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { flow, pomo } from '#lib/state/timers.svelte.ts';
	import { NAME, PATHS } from '#lib/state/ui.svelte.ts';
	import { dayLabel, durMin, durMs, hms, initial, MIN, mmss, timeLabel } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	let expanded = $state(false);
	let peek = $state<number | null>(null);

	// Al volver a Inicio se pide la semana otra vez (p. ej. tras cambiar el inicio de semana).
	onMount(() => {
		app.refreshWeek();
	});

	const days = $derived(app.weekDays);
	const total = $derived(days.reduce((a, d) => a + d.work, 0));
	const max = $derived(Math.max(60 * MIN, ...days.map((d) => d.work)));
	const rows = $derived(expanded ? app.rows : app.rows.slice(0, 3));

	const quick = $derived.by(() => {
		const pr = app.selected;
		const s = app.settings;
		return [
			{ m: 'flow' as const, on: flow.live, sub: pr ? `${durMin(pr.work_min)} · ${durMin(pr.rest_min)}` : '' },
			{ m: 'pomo' as const, on: pomo.live, sub: `${durMin(s.pomo_work_min)} · ${durMin(s.pomo_rest_min)} · ×${s.pomo_cycles}` }
		];
	});

	// Texto de la tarjeta de una sesión en curso.
	function liveText(m: 'flow' | 'pomo') {
		let run: boolean, txt: string;
		if (m === 'flow') {
			run = !!flow.active;
			const ph = flow.active ?? flow.lastPhase;
			txt = `${ph === 'work' ? t.work : t.rest} ${hms(flow.left(ph), app.settings.show_seconds)}`;
			if (!run && !flow.left(ph)) return { run, txt: `${t.completed} · ${txt}` };
		} else {
			run = pomo.running;
			txt = `${pomo.phase === 'work' ? t.work : t.rest} ${mmss(pomo.leftAt())}`;
		}
		return { run, txt: run ? txt : t.pausedAt(txt.split(' ').pop() ?? '') };
	}

	function start(m: 'flow' | 'pomo') {
		if (m === 'flow' && !flow.live) flow.begin();
		if (m === 'pomo' && !pomo.live) pomo.begin();
		goto(PATHS[m]);
	}

	async function toggleAll() {
		expanded = !expanded;
		if (expanded) await app.loadAllHistory();
	}
</script>

<section class="view" aria-labelledby="h-home">
	<header class="top"><h1 id="h-home" tabindex="-1">{t.home}</h1></header>
	<div class="home-grid">
		<div class="home-main">
			<section class="week" aria-label={t.weekAria}>
				<p class="summary">
					<strong>{durMs(peek === null ? total : days[peek].work)}</strong><span
						>{t.ofWork} · {peek === null ? t.thisWeek : dayLabel(days[peek].ts)}</span
					>
				</p>
				<div class={['bars', peek !== null && 'peek']}>
					{#each days as d, i (d.ts)}
						{#if d.future}
							<!-- Día que aún no ha llegado: más tenue, sin línea mínima y sin lectura. -->
							<span class="bcol future" role="img" aria-label="{dayLabel(d.ts)}: {t.notYet}">
								<span class="bar-area"></span>
								<span class="blabel" aria-hidden="true">{initial(d.ts)}</span>
							</span>
						{:else}
							<button
								type="button"
								class={['bcol', d.today && 'today', peek === i && 'cur']}
								aria-label="{dayLabel(d.ts)}: {durMs(d.work)}"
								onpointerenter={() => (peek = i)}
								onpointerleave={() => (peek = null)}
								onfocus={() => (peek = i)}
								onblur={() => (peek = null)}
							>
								<span class="bar-area"
									><i class={{ zero: !d.work }} style:height="{d.work ? Math.max(4, (d.work / max) * 100) : 0}%"></i></span
								>
								<span class="blabel" aria-hidden="true">{d.today ? t.today : initial(d.ts)}</span>
							</button>
						{/if}
					{/each}
				</div>
			</section>
			<section class="recent" aria-labelledby="history-title">
				<div class="panel-head">
					<h2 id="history-title">{t.recent}</h2>
					{#if app.count > 3}
						<button type="button" class="more" aria-expanded={expanded} aria-controls="hist-body" onclick={toggleAll}>
							{expanded ? t.showLess : t.showAll(app.count)}
						</button>
					{/if}
				</div>
				{#if app.rows.length}
					<ul class="rlist" id="hist-body">
						{#each rows as r (r.key)}
							<li class="ritem" title={r.pending ? t.pendingSync : undefined}>
								<Tile name={r.mode} />
								<span class="rname">{NAME[r.mode]}</span>
								<span class="rwhen">{dayLabel(r.start)}, {timeLabel(r.start, app.settings.h12)}{r.pending ? t.notSynced : ''}</span>
								<span class="rdur">{durMs(r.work)}</span>
							</li>
						{/each}
					</ul>
				{:else}
					<div class="empty">
						<span class="tile" aria-hidden="true"><Icon name="clock" /></span>
						<p>{t.noSessions}</p>
					</div>
				{/if}
			</section>
		</div>
		<section class="quick" aria-labelledby="quick-h">
			<div class="panel-head"><h2 id="quick-h">{t.start}</h2></div>
			<div class="quick-list">
				{#each quick as q (q.m)}
					{const lbl = $derived(q.on ? t.open(NAME[q.m]) : t.launch(NAME[q.m]))}
					<div class={['qcard', q.on && 'on']}>
						<Tile name={q.m} />
						<div class="qtext">
							<p class="qname">{NAME[q.m]}</p>
							<p class="qsub">
								{#if q.on}
									{const l = $derived(liveText(q.m))}
									<span class={['now', !l.run && 'paused']}>{l.txt}</span>
								{:else}
									{q.sub}
								{/if}
							</p>
						</div>
						<button type="button" class="play qbtn" aria-label={lbl} title={lbl} onclick={() => start(q.m)}>
							<Icon name={q.on ? 'arrow' : 'play'} />
						</button>
					</div>
				{/each}
			</div>
		</section>
	</div>
</section>
