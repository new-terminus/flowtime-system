<script lang="ts">
	import TimerFace from '#lib/components/TimerFace.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { pomo } from '#lib/state/timers.svelte.ts';
	import { durMin, MIN } from '#lib/format.ts';
	import { onMount } from 'svelte';
	import { api, type PomoPreset } from '#lib/api.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	const LIM = { work: [5, 120], rest: [1, 30], cycles: [1, 8] } as const;
	type K = keyof typeof LIM;
	const FIELD = { work: 'work_min', rest: 'rest_min', cycles: 'cycles' } as const;
	const LBL: Record<K, string> = $derived({ work: t.work, rest: t.rest, cycles: t.cycles });
	const LOW: Record<K, string> = $derived({ work: t.workLower, rest: t.restLower, cycles: t.cyclesLower });
	const ICON: Record<K, string> = { work: 'work', rest: 'rest', cycles: 'cycle' };

	let playBtn = $state<HTMLButtonElement>();
	let presets = $state<PomoPreset[]>([]);
	let busy = $state(false);
	const current = $derived({
		work_min: app.settings.pomo_work_min,
		rest_min: app.settings.pomo_rest_min,
		cycles: app.settings.pomo_cycles
	});
	const selected = $derived(presets.find(p =>
		p.work_min === current.work_min && p.rest_min === current.rest_min && p.cycles === current.cycles
	));

	const visiblePresets = $derived(selected ? presets : [{ id: 0, ...current }, ...presets]);
	let adding = $state(false);
	let draft = $state({ work_min: 25, rest_min: 5, cycles: 4 });
	const duplicate = $derived(presets.some(p =>
		p.work_min === draft.work_min && p.rest_min === draft.rest_min && p.cycles === draft.cycles
	));

	async function savePreset(event: SubmitEvent) {
		event.preventDefault();
		if (duplicate || busy) return;
		const preset = { ...draft };
		if (await refreshPresets(() => api.savePreset(preset))) {
			adding = false;
			applyPreset(preset);
		}
	}

	async function refreshPresets(request: () => Promise<PomoPreset[]>) {
		if (busy) return;
		busy = true;
		try {
			presets = await request();
			return true;
		} catch (error) {
			app.toastError(error);
		} finally {
			busy = false;
		}
	}

	let panelOpen = $state(true);
	onMount(() => {
		panelOpen = (document.querySelector('.wrap')?.clientWidth ?? 1000) > 600;
		void refreshPresets(api.presets);
	});

	function applyPreset(preset: Omit<PomoPreset, 'id'>) {
		if (pomo.live || busy) return;
		void app.updateSettings({
			pomo_work_min: preset.work_min,
			pomo_rest_min: preset.rest_min,
			pomo_cycles: preset.cycles
		});
		if (pomo.done) pomo.reset();
		pomo.syncLength();
	}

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

	const value = (k: K) => draft[FIELD[k]];
	const stepOf = (k: K, v: number, d: number) => (k === 'work' ? 5 : k === 'rest' ? ((d > 0 ? v < 5 : v <= 5) ? 1 : 5) : 1);
	function step(k: K, d: number) {
		const v = value(k);
		draft[FIELD[k]] = Math.min(LIM[k][1], Math.max(LIM[k][0], v + d * stepOf(k, v, d)));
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
			{#if pomo.live}
				<button type="button" class="ib finish-session" aria-label={t.finishSave} title={t.finishSave} onclick={finish}>
					<Icon name="stop" />
				</button>
			{/if}
			<button type="button" class="ib" aria-controls="pomo-panel" aria-expanded={panelOpen}
				aria-label={t.presets} title={t.presets} onclick={() => panelOpen = !panelOpen}>
				<Icon name="panel" />
			</button>
		</div>
	</header>
	<div class={['pomo', !panelOpen && 'closed']}>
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
			<TimerFace ms={left} offset={pomo.done ? 0 : frac * 100} countdown>
				<p class="pcycle" aria-label={t.cycleOf(Math.min(pomo.cycle, n), n)}>
					{#each { length: n } as _, i (i)}
						<i class={{ done: pomo.done || i < pomo.cycle - 1, cur: !pomo.done && i === pomo.cycle - 1 }}></i>
					{/each}
				</p>
			</TimerFace>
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
		<section class="psettings" id="pomo-panel" hidden={!panelOpen} aria-labelledby="ps-h">
			<div class="panel-head">
				<h2 id="ps-h">{t.presets}</h2>
				<button type="button" class="ib new-preset" aria-label={t.newPreset} title={t.newPreset}
					aria-expanded={adding} disabled={!app.ready || busy}
					onclick={() => {
						if (!adding) draft = { ...current };
						adding = !adding;
					}}>
					<Icon name="plus" />
				</button>
			</div>
			{#if adding}
				<form class="add" onsubmit={savePreset}>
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
								disabled={busy || v <= LIM[k][0]}
								onclick={() => step(k, -1)}><Icon name="minus" /></button
							>
							<button
								type="button"
								class="ib"
								aria-label={t.more(LOW[k])}
								title={t.more(LOW[k])}
								disabled={busy || v >= LIM[k][1]}
								onclick={() => step(k, 1)}><Icon name="plus" /></button
							>
						</div>
					{/each}
					<div class="form-actions">
						<button type="button" class="ib" disabled={busy} aria-label={t.cancel} title={t.cancel} onclick={() => adding = false}>
							<Icon name="x" />
						</button>
						<button type="submit" class="ib ok save-preset" disabled={busy || duplicate} aria-label={t.savePreset} title={t.savePreset}>
							<Icon name="check" />
						</button>
					</div>
				</form>
			{/if}
			{#if app.ready}
				<ul class="list presets" aria-labelledby="ps-h">
					{#each visiblePresets as preset (preset.id)}
						{const label = $derived(`${t.work} ${durMin(preset.work_min)}, ${t.rest} ${durMin(preset.rest_min)}, ${t.cycles} ${preset.cycles}`)}
						<li class="pair">
							<button type="button" class="pick" aria-label={label} aria-pressed={(selected?.id ?? 0) === preset.id}
								disabled={busy || pomo.live || !app.ready} onclick={() => applyPreset(preset)}>
								<span><Icon name="work" />{durMin(preset.work_min)}</span>
								<span><Icon name="rest" />{durMin(preset.rest_min)}</span>
								<span class="preset-count"><Icon name="cycle" />× {preset.cycles}</span>
							</button>
							{#if preset.id}
								<button type="button" class="ib del" disabled={busy} title={t.delete} aria-label="{t.delete} · {label}"
									onclick={() => refreshPresets(() => api.deletePreset(preset.id))}>
									<Icon name="trash" />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</section>
