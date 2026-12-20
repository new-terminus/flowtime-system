<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import TimerFace from '#lib/components/TimerFace.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { okEmail } from '#lib/format.ts';
	import { ApiError, TONES, type Settings, type Tone } from '#lib/api.ts';
	import { errorText, i18n, LANG_NAMES, LANGS, type Lang } from '#lib/i18n.svelte.ts';
	import { notify } from '#lib/notify.svelte.ts';

	const t = $derived(i18n.t);
	const styles: Settings['clock_style'][] = ['circular', 'digital', 'analog', 'flip'];

	const VIEWS = $derived({ home: t.home, flow: 'Flowtime', pomo: 'Pomodoro' });

	let name = $state('');
	let email = $state('');
	/** Error mostrado; se traduce al pintarlo para seguir el idioma actual. */
	let err = $state<unknown>(null);
	let bad = $state<'name' | 'email' | 'cur' | 'new' | null>(null);
	let pwOpen = $state(false);
	let cur = $state('');
	let next = $state('');
	let armed = $state(false);
	let armTimer: ReturnType<typeof setTimeout> | undefined;
	let nameEl = $state<HTMLInputElement>();
	let emailEl = $state<HTMLInputElement>();
	let curEl = $state<HTMLInputElement>();
	let nextEl = $state<HTMLInputElement>();
	let pwToggle = $state<HTMLButtonElement>();

	// Rellena los campos con los datos de la cuenta (y al cambiar de usuario).
	$effect.pre(() => {
		name = app.user?.name ?? '';
		email = app.user?.email ?? '';
	});

	const dirtyName = $derived(!!app.user && name.trim() !== app.user.name);
	const dirtyEmail = $derived(!!app.user && email.trim() !== app.user.email);
	const n = $derived(app.count);

	function fail(code: unknown, field: NonNullable<typeof bad>) {
		err = typeof code === 'string' ? { code } : code;
		bad = field;
		({ name: nameEl, email: emailEl, cur: curEl, new: nextEl })[field]?.focus();
	}

	function clearErr() {
		err = null;
		bad = null;
	}

	async function saveField(e: SubmitEvent, k: 'name' | 'email') {
		e.preventDefault();
		clearErr();
		if (!app.user) return;
		const v = (k === 'name' ? name : email).trim();
		if (v === app.user[k]) return;
		if (k === 'name' && !v) return fail('name_required', 'name');
		if (k === 'email' && !okEmail(v)) return fail('invalid_email', 'email');
		try {
			await app.updateMe({ [k]: v });
		} catch (e) {
			return fail(e, k);
		}
		(k === 'name' ? nameEl : emailEl)?.blur();
		app.toast(() => (k === 'name' ? i18n.t.nameUpdated : i18n.t.emailUpdated));
	}

	function escField(e: KeyboardEvent, k: 'name' | 'email') {
		if (e.key !== 'Escape' || !app.user) return;
		if (k === 'name') name = app.user.name;
		else email = app.user.email;
		clearErr();
	}

	async function setPw(open: boolean) {
		pwOpen = open;
		cur = next = '';
		clearErr();
		await tick();
		(open ? curEl : pwToggle)?.focus();
	}

	async function savePw(e: SubmitEvent) {
		e.preventDefault();
		clearErr();
		if (!cur) return fail('current_password_required', 'cur');
		if (next.length < 6) return fail('new_password_too_short', 'new');
		try {
			await app.changePassword(cur, next);
		} catch (e) {
			return fail(e, e instanceof ApiError && e.code === 'new_password_too_short' ? 'new' : 'cur');
		}
		await setPw(false);
		app.toast(() => i18n.t.passwordUpdated);
	}

	function set<K extends keyof Settings>(k: K, v: Settings[K]) {
		app.updateSettings({ [k]: v } as Partial<Settings>);
	}

	// ---------- Notificaciones ----------

	const REMINDERS = [0, 25, 50, 90] as const;
	const perm = $derived(notify.permission);
	const permText = $derived(
		{ granted: t.permGranted, default: t.permDefault, denied: t.permDenied, unsupported: t.permUnsupported }[perm]
	);
	/** El interruptor solo se ve activado si además hay permiso. */
	const systemOn = $derived(app.settings.notify_system && perm === 'granted');
	let vol = $state(60);
	$effect.pre(() => {
		vol = app.settings.sound_volume;
	});

	// Sonido: un tono para todos los avisos, repeticiones y volumen (solo con Sonido activado).
	const REPEATS = [1, 2, 3] as const;
	const soundOn = $derived(app.settings.notify_sound);
	const toneName = $derived(t.tones[app.settings.sound_tone] ?? t.tones.bell);

	function setTone(v: Tone) {
		set('sound_tone', v);
		// Al elegir un tono se escucha una vez, como en cualquier selector de sonidos.
		void notify.preview(v, 1, vol);
	}

	// El permiso se pide aquí, al activar la opción, nunca al cargar la app.
	async function toggleSystem(e: Event & { currentTarget: HTMLInputElement }) {
		const el = e.currentTarget;
		if (!el.checked) return set('notify_system', false);
		const granted = perm === 'granted' || (await notify.requestPermission());
		el.checked = granted;
		if (granted) set('notify_system', true);
		else app.toast(() => i18n.t.permRefused, { kind: 'error', key: 'perm' });
	}

	function exportCsv() {
		if (app.user && !app.pending.length) {
			// El servidor genera el CSV con todo el historial, en el idioma actual.
			const a = document.createElement('a');
			a.href = `/api/sessions/export?lang=${i18n.lang}`;
			a.download = t.csvFile;
			a.click();
		} else {
			// Con sesiones pendientes de enviar (sin conexión): se exporta lo que hay en este dispositivo.
			const lines = [
				t.csvHeader,
				...[...app.rows].reverse().map((r) => [r.mode === 'flow' ? 'Flowtime' : 'Pomodoro', new Date(r.start).toISOString(), String(Math.round(r.work / 60000))])
			];
			const a = document.createElement('a');
			a.href = URL.createObjectURL(new Blob([lines.map((l) => l.join(',')).join('\n')], { type: 'text/csv' }));
			a.download = t.csvFile;
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		}
		const count = n;
		app.toast(() => i18n.t.exported(count));
	}

	// Borrar pide confirmación: el primer clic arma el botón durante 4 s.
	async function clear() {
		if (!armed) {
			armed = true;
			armTimer = setTimeout(() => (armed = false), 4000);
			return;
		}
		clearTimeout(armTimer);
		armed = false;
		await app.clearHistory();
		app.toast(() => i18n.t.cleared);
	}
</script>

<section class="view" aria-labelledby="h-set">
	<header class="top"><h1 id="h-set" tabindex="-1">{t.settings}</h1></header>
	<div class="cfg">
		<section class="card" aria-labelledby="c-h">
			<h2 id="c-h">{t.account}</h2>
			{#if app.user}
				<div>
					<form class="row" novalidate onsubmit={(e) => saveField(e, 'name')}>
						<label class="row-l" for="s-name"><Icon name="user" />{t.name}</label>
						<span class="inline">
							<input
								class={['in', bad === 'name' && 'bad']}
								id="s-name"
								autocomplete="name"
								bind:this={nameEl}
								bind:value={name}
								oninput={clearErr}
								onkeydown={(e) => escField(e, 'name')}
							/>
							{#if dirtyName}
								<button type="submit" class="ib ok-sm" aria-label={t.saveName} title={t.saveName}><Icon name="check" /></button>
							{/if}
						</span>
					</form>
					<form class="row" novalidate onsubmit={(e) => saveField(e, 'email')}>
						<label class="row-l" for="s-email"><Icon name="mail" />{t.email}</label>
						<span class="inline">
							<input
								class={['in', bad === 'email' && 'bad']}
								id="s-email"
								type="email"
								autocomplete="email"
								bind:this={emailEl}
								bind:value={email}
								oninput={clearErr}
								onkeydown={(e) => escField(e, 'email')}
							/>
							{#if dirtyEmail}
								<button type="submit" class="ib ok-sm" aria-label={t.saveEmail} title={t.saveEmail}><Icon name="check" /></button>
							{/if}
						</span>
					</form>
					<div class="row">
						<span class="row-l"><Icon name="lock" />{t.password}</span>
						{#if !pwOpen}
							<button type="button" class="btn" aria-expanded="false" aria-controls="pw-form" bind:this={pwToggle} onclick={() => setPw(true)}>{t.change}</button>
						{/if}
					</div>
					{#if pwOpen}
						<form class="pw" id="pw-form" novalidate onsubmit={savePw}>
							<label class={['field', bad === 'cur' && 'bad']}>
								<Icon name="lock" /><span class="sr">{t.currentPassword}</span>
								<input type="password" placeholder={t.currentPh} autocomplete="current-password" bind:this={curEl} bind:value={cur} oninput={clearErr} />
							</label>
							<label class={['field', bad === 'new' && 'bad']}>
								<Icon name="lock" /><span class="sr">{t.newPassword}</span>
								<input type="password" placeholder={t.newPh} autocomplete="new-password" bind:this={nextEl} bind:value={next} oninput={clearErr} />
							</label>
							<div class="row-actions end">
								<button type="button" class="btn ghost" onclick={() => setPw(false)}>{t.cancel}</button>
								<button type="submit" class="btn primary">{t.save}</button>
							</div>
						</form>
					{/if}
					{#if err}<p class="err pad" role="alert">{errorText(err)}</p>{/if}
				</div>
			{/if}
		</section>

		<section class="card" aria-labelledby="g-h">
			<h2 id="g-h">{t.general}</h2>
			<div class="row">
				<label class="row-l" for="pref-lang"><Icon name="globe" />{t.language}</label>
				<span class="sel">
					<select
						id="pref-lang"
						value={app.settings.lang}
						onchange={(e) => {
							const v = e.currentTarget.value as Lang;
							set('lang', v);
							app.toast(() => i18n.t.languageSet(LANG_NAMES[v]));
						}}
					>
						{#each LANGS as v (v)}<option value={v} lang={v}>{LANG_NAMES[v]}</option>{/each}
					</select>
					<Icon name="chev" />
				</span>
			</div>
			<div class="row">
				<label class="row-l" for="pref-start"><Icon name="home" />{t.startView}</label>
				<span class="sel">
					<select
						id="pref-start"
						value={app.settings.start_view}
						onchange={(e) => {
							const v = e.currentTarget.value as Settings['start_view'];
							set('start_view', v);
							app.toast(() => i18n.t.willOpen(VIEWS[v]));
						}}
					>
						{#each Object.entries(VIEWS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
					</select>
					<Icon name="chev" />
				</span>
			</div>
			<div class="row">
				<span class="row-l" id="week-l"><Icon name="cal" />{t.weekStart}</span>
				<div class="seg" role="radiogroup" aria-labelledby="week-l">
					<button type="button" role="radio" aria-checked={app.settings.week_start === 'mon'} onclick={() => set('week_start', 'mon')}>{t.monday}</button>
					<button type="button" role="radio" aria-checked={app.settings.week_start === 'sun'} onclick={() => set('week_start', 'sun')}>{t.sunday}</button>
				</div>
			</div>
			<div class="row">
				<span class="row-l" id="fmt-l"><Icon name="clock" />{t.timeFormat}</span>
				<div class="seg" role="radiogroup" aria-labelledby="fmt-l">
					<button type="button" role="radio" aria-checked={!app.settings.h12} onclick={() => set('h12', false)}>24 h</button>
					<button type="button" role="radio" aria-checked={app.settings.h12} onclick={() => set('h12', true)}>12 h</button>
				</div>
			</div>
		</section>

		<section class="card" aria-labelledby="t-h">
			<h2 id="t-h">{t.timers}</h2>
			<fieldset id="clock-style">
				<legend><span class="row-l"><Icon name="clock" />{t.clockStyle} · Flowtime / Pomodoro</span></legend>
				<div class="face-options">
					{#each styles as style (style)}
						<label>
							<input type="radio" name="clock-style" value={style} checked={app.settings.clock_style === style}
								onchange={() => set('clock_style', style)} />
							<div aria-hidden="true">
								<TimerFace preview={style} ms={1394000} offset={100 * (1 - 1394 / 1800)} countdown />
							</div>
							{t.clockStyles[style]}
						</label>
					{/each}
				</div>
			</fieldset>
			<label class="row">
				<span class="row-l"><Icon name="sec" />{t.showSeconds}</span>
				<input type="checkbox" role="switch" class="switch" checked={app.settings.show_seconds} onchange={(e) => set('show_seconds', e.currentTarget.checked)} />
			</label>
			<label class="row">
				<span class="row-l"><Icon name="auto" />{t.chainPhases}</span>
				<input type="checkbox" role="switch" class="switch" checked={app.settings.chain_phases} onchange={(e) => set('chain_phases', e.currentTarget.checked)} />
			</label>
		</section>

		<section class="card" aria-labelledby="n-h">
			<h2 id="n-h">{t.notifications}</h2>
			<label class="row">
				<span class="row-l"><Icon name="bell" /><span>{t.systemNotifs}<small id="perm-state" data-perm={perm}>{permText}</small></span></span>
				<input
					type="checkbox"
					role="switch"
					class="switch"
					id="n-system"
					aria-describedby="perm-state"
					checked={systemOn}
					disabled={perm === 'unsupported'}
					onchange={toggleSystem}
				/>
			</label>
			<div class="row">
				<label class="row-l" for="n-sound"><Icon name="vol" /><span>{t.sound}<small>{t.soundHint}</small></span></label>
				<input type="checkbox" role="switch" class="switch" id="n-sound" checked={app.settings.notify_sound} onchange={(e) => set('notify_sound', e.currentTarget.checked)} />
			</div>
			{#if soundOn}
				<div class="sounds" id="n-sounds">
					<div class="row">
						<label class="row-l" for="n-tone"><Icon name="bell" /><span>{t.tone}<small>{t.toneHint}</small></span></label>
						<span class="tone-pick">
							<span class="sel">
								<select id="n-tone" value={app.settings.sound_tone} onchange={(e) => setTone(e.currentTarget.value as Tone)}>
									{#each TONES as v (v)}<option value={v}>{t.tones[v]}</option>{/each}
								</select>
								<Icon name="chev" />
							</span>
							<button
								type="button"
								class="btn"
								id="n-test"
								title={t.testTone(toneName, app.settings.sound_repeat)}
								onclick={() => notify.preview(app.settings.sound_tone, app.settings.sound_repeat, vol)}><Icon name="play" />{t.test}</button
							>
						</span>
					</div>
					<div class="row">
						<span class="row-l" id="n-repeat-l"><Icon name="cycle" />{t.repeat}</span>
						<div class="seg" role="radiogroup" aria-labelledby="n-repeat-l" id="n-repeat">
							{#each REPEATS as r (r)}
								<button type="button" role="radio" aria-checked={app.settings.sound_repeat === r} aria-label={t.times(r)} title={t.times(r)} onclick={() => set('sound_repeat', r)}>{r}×</button>
							{/each}
						</div>
					</div>
					<div class="row">
						<label class="row-l" for="n-vol"><Icon name="wave" />{t.volume}</label>
						<span class="vol">
							<input type="range" id="n-vol" min="0" max="100" step="5" bind:value={vol} style:--v="{vol}%" onchange={() => set('sound_volume', vol)} />
							<output for="n-vol">{vol}</output>
						</span>
					</div>
				</div>
			{/if}
			<label class="row">
				<span class="row-l"><Icon name="pomo" /><span>{t.pomoAlerts}<small>{t.pomoAlertsHint}</small></span></span>
				<input type="checkbox" role="switch" class="switch" id="n-pomo" checked={app.settings.notify_pomo} onchange={(e) => set('notify_pomo', e.currentTarget.checked)} />
			</label>
			<label class="row">
				<span class="row-l"><Icon name="rest" /><span>{t.flowAlert}<small>{t.flowAlertHint}</small></span></span>
				<input type="checkbox" role="switch" class="switch" id="n-flow" checked={app.settings.notify_flow} onchange={(e) => set('notify_flow', e.currentTarget.checked)} />
			</label>
			<div class="row">
				<label class="row-l" for="n-remind"><Icon name="clock" /><span>{t.breakReminder}<small>{t.breakReminderHint}</small></span></label>
				<span class="sel">
					<select
						id="n-remind"
						value={app.settings.break_reminder_min}
						onchange={(e) => set('break_reminder_min', Number(e.currentTarget.value) as Settings['break_reminder_min'])}
					>
						{#each REMINDERS as m (m)}<option value={m}>{m ? t.minutes(m) : t.off}</option>{/each}
					</select>
					<Icon name="chev" />
				</span>
			</div>
		</section>
		<section class="card" aria-labelledby="d-h">
			<h2 id="d-h">{t.data}</h2>
			<div class="row">
				<span class="row-l"><Icon name="db" /><span>{t.history}<small>{t.sessions(n)}</small></span></span>
				<div class="row-actions">
					<button type="button" class="btn" disabled={!n} onclick={exportCsv}><Icon name="down" />CSV</button>
					<button type="button" class={['btn danger', armed && 'armed']} disabled={!n} onclick={clear}>{armed ? t.confirm : t.clear}</button>
				</div>
			</div>
		</section>
	</div>
</section>
