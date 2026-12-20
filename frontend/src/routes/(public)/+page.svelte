<script lang="ts">
	// Presentación: lo que ve quien no tiene sesión. Desde aquí se llega a Entrar y Crear cuenta.
	// Con sesión, el servidor ya ha redirigido a la "Pantalla al abrir" (hooks.server.ts).
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Icon from '#lib/components/Icon.svelte';
	import PubHeader from '#lib/components/pub/PubHeader.svelte';
	import Showcase from '#lib/components/pub/Showcase.svelte';
	import ShowClock from '#lib/components/pub/ShowClock.svelte';
	import ShowWeek from '#lib/components/pub/ShowWeek.svelte';
	import { FLOW, POMO } from '#lib/components/pub/sample.ts';
	import { reveal } from '#lib/components/pub/reveal.ts';
	import { rememberedStart } from '#lib/state/app.svelte.ts';
	import { durMin } from '#lib/format.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);

	// Inicio de semana de la mini vista de Inicio (se puede probar aquí mismo).
	let weekStart = $state<'mon' | 'sun'>('mon');

	const TONES = ['bell', 'marimba', 'glass', 'zen'] as const;

	const traits = $derived([
		{ icon: 'globe', title: t.trLang, text: t.trLangText },
		{ icon: 'down', title: t.trPwa, text: t.trPwaText },
		{ icon: 'db', title: t.trOwn, text: t.trOwnText },
		{ icon: 'list', title: t.trExport, text: t.trExportText }
	]);

	// La PWA abre en /: sin conexión el servidor no puede redirigir, así que si en este navegador
	// había una cuenta abierta se va directamente a su pantalla al abrir.
	onMount(() => {
		const start = rememberedStart();
		if (!navigator.onLine && start) goto(start, { replaceState: true });
	});
</script>

<svelte:head>
	<title>Flowtime</title>
</svelte:head>

<PubHeader actions />
<main class="pub-page landing">
	<section class="hero" aria-labelledby="hero-h">
		<div class="hero-copy">
			<h1 id="hero-h" tabindex="-1">{t.heroTitle}</h1>
			<p class="hero-sub">{t.heroSub}</p>
			<div class="hero-ctas">
				<a class="btn primary lg" href="/registro">{t.signUp}<Icon name="arrow" /></a>
				<a class="btn lg" href="/entrar">{t.signIn}</a>
			</div>
		</div>
		<div class="hero-shot">
			<Showcase />
		</div>
	</section>

	<section class="features" aria-label={t.featuresLabel}>
		<article class="feature" {@attach reveal}>
			<div class="feature-text">
				<span class="tile" aria-hidden="true"><Icon name="flow" /></span>
				<h2>Flowtime</h2>
				<p>{t.fFlowText}</p>
			</div>
			<div class="feature-view fv-flow" aria-hidden="true">
				<div class="fv-clocks">
					<ShowClock phase="work" ms={FLOW.work} goal={FLOW.pair.work} on actions={false} />
					<ShowClock phase="rest" ms={FLOW.rest} goal={FLOW.pair.rest} actions={false} />
				</div>
				<ul class="list fv-pairs">
					{#each FLOW.pairs as p (p.work)}
						<li class={['pick', p.on && 'picked']}>
							<span><Icon name="work" />{p.work} min</span>
							<span><Icon name="rest" />{p.rest} min</span>
						</li>
					{/each}
				</ul>
			</div>
		</article>

		<article class="feature" {@attach reveal}>
			<div class="feature-text">
				<span class="tile" aria-hidden="true"><Icon name="pomo" /></span>
				<h2>Pomodoro</h2>
				<p>{t.fPomoText}</p>
			</div>
			<div class="feature-view fv-pomo" aria-hidden="true">
				<div class="psettings fv-steps">
					<div class="step"><Icon name="work" /><output>{durMin(POMO.work)}</output><span class="ib"><Icon name="minus" /></span><span class="ib"><Icon name="plus" /></span></div>
					<div class="step r"><Icon name="rest" /><output>{durMin(POMO.rest)}</output><span class="ib"><Icon name="minus" /></span><span class="ib"><Icon name="plus" /></span></div>
					<div class="step c"><Icon name="cycle" /><output>× {POMO.cycles}</output><span class="ib"><Icon name="minus" /></span><span class="ib"><Icon name="plus" /></span></div>
				</div>
				<p class="fv-cycle">{t.cycleOf(POMO.cycle, POMO.cycles)}</p>
				<div class="bar fv-bar">
					{#each { length: POMO.cycles * 2 - 1 } as _, i (i)}
						<span class={{ r: i % 2 === 1 }} style:flex={i % 2 ? POMO.rest : POMO.work}><i style:width="{i < 2 ? 100 : i === 2 ? 26 : 0}%"></i></span>
					{/each}
				</div>
			</div>
		</article>

		<article class="feature" {@attach reveal}>
			<div class="feature-text">
				<span class="tile" aria-hidden="true"><Icon name="home" /></span>
				<h2>{t.home}</h2>
				<p>{t.fHomeText}</p>
			</div>
			<div class="feature-view fv-week">
				<div aria-hidden="true"><ShowWeek {weekStart} /></div>
				<div class="fv-start">
					<span id="fv-start-l">{t.weekStart}</span>
					<div class="seg" role="group" aria-labelledby="fv-start-l">
						<button type="button" aria-pressed={weekStart === 'mon'} onclick={() => (weekStart = 'mon')}>{t.monday}</button>
						<button type="button" aria-pressed={weekStart === 'sun'} onclick={() => (weekStart = 'sun')}>{t.sunday}</button>
					</div>
				</div>
			</div>
		</article>

		<article class="feature" {@attach reveal}>
			<div class="feature-text">
				<span class="tile" aria-hidden="true"><Icon name="bell" /></span>
				<h2>{t.fNotifyTitle}</h2>
				<p>{t.fNotifyText}</p>
			</div>
			<div class="feature-view fv-notify" aria-hidden="true">
				<div class="toast phase">
					<span class="toast-ic"><Icon name="rest" /></span>
					<span class="toast-msg"><strong>{t.focusEnded}</strong><span>{t.restStarts}</span></span>
					<span class="toast-acts"><span class="btn">{t.skip}</span></span>
				</div>
				<div class="toast">
					<span class="toast-ic"><Icon name="work" /></span>
					<span class="toast-msg"><strong>{t.restEnded}</strong><span>{t.focusStarts}</span></span>
				</div>
				<div class="fv-tones">
					<Icon name="vol" />
					{#each TONES as tone (tone)}
						<span class={['fv-tone', tone === 'marimba' && 'on']}>{t.tones[tone]}</span>
					{/each}
					<span class="fv-tone extra">+8</span>
				</div>
			</div>
		</article>
	</section>

	<section class="traits" aria-labelledby="traits-h" {@attach reveal}>
		<h2 id="traits-h" class="eyebrow">{t.details}</h2>
		<ul>
			{#each traits as tr (tr.icon)}
				<li>
					<span class="tile" aria-hidden="true"><Icon name={tr.icon} /></span>
					<div>
						<h3>{tr.title}</h3>
						<p>{tr.text}</p>
					</div>
				</li>
			{/each}
		</ul>
	</section>

	<section class="final" aria-labelledby="final-h" {@attach reveal}>
		<div>
			<h2 id="final-h">{t.finalTitle}</h2>
			<p>{t.finalText}</p>
		</div>
		<a class="btn primary lg" href="/registro">{t.signUp}<Icon name="arrow" /></a>
	</section>
</main>
<footer class="pub-foot">
	<span class="pub-logo sm"><span class="logo-mark" aria-hidden="true"><Icon name="flow" /></span>Flowtime</span>
	<span>{t.footer}</span>
</footer>
