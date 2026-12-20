<script lang="ts">
	import { onMount, tick } from 'svelte';
	import TimerFace from '#lib/components/TimerFace.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { flow, type Phase } from '#lib/state/timers.svelte.ts';
	import { durMin, hms, MIN } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	const PH = $derived({ work: t.workLower, rest: t.restLower });
	const phases: { p: Phase; title: string; icon: string }[] = $derived([
		{ p: 'work', title: t.work, icon: 'work' },
		{ p: 'rest', title: t.rest, icon: 'rest' }
	]);

	let panelOpen = $state(true);
	let adding = $state(false);
	let fWork = $state<number | null>(null);
	let fRest = $state<number | null>(null);
	let addBtn = $state<HTMLButtonElement>();
	let workInput = $state<HTMLInputElement>();
	let workPlay = $state<HTMLButtonElement>();

	onMount(() => {
		// Igual que la maqueta: en pantallas estrechas el panel de pares empieza plegado.
		panelOpen = (document.querySelector('.wrap')?.clientWidth ?? 1000) > 600;
	});

	function clock(p: Phase) {
		const goal = flow.viewingOther ? app.selected[p === 'work' ? 'work_min' : 'rest_min'] * MIN : flow.limits[p];
		const ms = flow.viewingOther ? Math.max(0, goal - (flow.parked[app.selected.id]?.[p] ?? 0)) : flow.left(p);
		return { ms, goal, over: ms === 0, offset: 100 * (1 - ms / goal) };
	}

	function playLabel(p: Phase) {
		if (flow.viewingOther) return t.otherPair;
		if (!flow.left(p)) return `${t.again} · ${PH[p]}`;
		return (flow.active === p ? t.pause : flow.totals[p] ? t.resume : t.startPhase)(PH[p]);
	}

	async function openAdd() {
		adding = true;
		await tick();
		workInput?.focus();
	}

	function cancelAdd() {
		fWork = fRest = null;
		adding = false;
		addBtn?.focus();
	}

	async function submitPair(e: SubmitEvent) {
		e.preventDefault();
		const form = e.currentTarget as HTMLFormElement;
		if (!form.reportValidity() || !fWork || !fRest) return;
		await app.addPair(fWork, fRest);
		fWork = fRest = null;
		adding = false;
	}

	async function del(id: number) {
		await app.deletePair(id);
		addBtn?.focus();
	}

	async function finish() {
		await flow.finish();
		workPlay?.focus();
	}
</script>

<section class="view" aria-labelledby="h-flow">
	<header class="top">
		<h1 id="h-flow" tabindex="-1">Flowtime</h1>
		<div class="tools">
			{#if flow.start}
				<button type="button" class="ib" aria-label={t.finishSave} title={t.finishSave} onclick={finish}>
					<Icon name="stop" />
				</button>
			{/if}
			<button
				type="button"
				class="ib"
				aria-controls="panel"
				aria-expanded={panelOpen}
				aria-label={t.pairsToggle}
				title={t.pairsToggle}
				onclick={() => (panelOpen = !panelOpen)}
			>
				<Icon name="panel" />
			</button>
		</div>
	</header>
	<div class={['content', !panelOpen && 'closed']}>
		<div class="clocks">
			{#each phases as ph (ph.p)}
				{const c = $derived(clock(ph.p))}
				{const lbl = $derived(playLabel(ph.p))}
				<section class={['clock', ph.p, !flow.viewingOther && flow.active === ph.p && 'on', c.over && 'over']} aria-labelledby="{ph.p}-h">
					<div class="clock-head">
						<h2 class="phase" id="{ph.p}-h"><Icon name={ph.icon} />{ph.title}</h2>
						<span class="guide">{durMin(c.goal / MIN)}</span>
					</div>
					<TimerFace ms={c.ms} offset={c.offset} />
					<div class="actions">
						<button type="button" class="ib round" disabled={flow.viewingOther} aria-label={t.resetPhase(PH[ph.p])} title={t.resetPhase(PH[ph.p])} onclick={() => flow.reset(ph.p)}>
							<Icon name="reset" />
						</button>
						{#if ph.p === 'work'}
							<button type="button" class="play" disabled={flow.viewingOther} aria-label={lbl} title={lbl} bind:this={workPlay} onclick={() => flow.toggle('work')}>
								<Icon name="play" class="p-play" /><Icon name="pause" class="p-pause" />
							</button>
						{:else}
							<button type="button" class="play" disabled={flow.viewingOther} aria-label={lbl} title={lbl} onclick={() => flow.toggle('rest')}>
								<Icon name="play" class="p-play" /><Icon name="pause" class="p-pause" />
							</button>
						{/if}
					</div>
				</section>
			{/each}
		</div>
		{#if panelOpen}
			<section class="panel" id="panel" aria-labelledby="panel-h">
				<div class="panel-head">
					<h2 id="panel-h">{t.pairs}</h2>
					<button type="button" class="ib" aria-label={t.newPair} title={t.newPair} bind:this={addBtn} onclick={openAdd}>
						<Icon name="plus" />
					</button>
				</div>
				<ul class="list">
					{#each app.pairs as pr (pr.id)}
						<li class={['pair', flow.active && flow.pairId === pr.id && 'running']}>
							<button
								type="button"
								class="pick"
								aria-pressed={pr.is_selected}
								aria-label={t.pairLabel(durMin(pr.work_min), durMin(pr.rest_min))}
								onclick={() => app.selectPair(pr.id)}
							>
								<span><Icon name="work" />{durMin(pr.work_min)}</span>
								<span><Icon name="rest" />{durMin(pr.rest_min)}</span>
							</button>
							{#if flow.active && flow.pairId === pr.id}
								<div class="running-pair">
									<small>{flow.active === 'work' ? t.work : t.rest}</small>
									<span role="timer">{hms(flow.left(flow.active), app.settings.show_seconds)}</span>
									<button type="button" class="ib" aria-label={t.pause(PH[flow.active])} title={t.pauseBtn} onclick={() => flow.pauseRunning()}>
										<Icon name="pause" />
									</button>
								</div>
							{:else if app.pairs.length > 1}
								<button
									type="button"
									class="ib del"
									aria-label={t.deletePair(durMin(pr.work_min), durMin(pr.rest_min))}
									title={t.delete}
									onclick={() => del(pr.id)}
								>
									<Icon name="trash" />
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#if adding}
					<form class="add" onsubmit={submitPair}>
						<label class="field">
							<Icon name="work" /><span class="sr">{t.workMinutes}</span>
							<input bind:this={workInput} bind:value={fWork} type="number" min="1" max="600" placeholder="90" required />
							<small aria-hidden="true">min</small>
						</label>
						<label class="field">
							<Icon name="rest" /><span class="sr">{t.restMinutes}</span>
							<input bind:value={fRest} type="number" min="1" max="600" placeholder="30" required />
							<small aria-hidden="true">min</small>
						</label>
						<div class="form-actions">
							<button type="button" class="ib" aria-label={t.cancel} title={t.cancel} onclick={cancelAdd}><Icon name="x" /></button>
							<button type="submit" class="ib ok" aria-label={t.savePair} title={t.savePair}><Icon name="check" /></button>
						</div>
					</form>
				{/if}
			</section>
		{/if}
	</div>
</section>
