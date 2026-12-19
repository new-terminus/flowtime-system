<script lang="ts">
	import { tick } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { okEmail } from '#lib/format.ts';
	import type { Settings } from '#lib/api.ts';

	const LANGS = { es: 'Español', en: 'English', pt: 'Português', ca: 'Català' } as const;
	const VIEWS = { home: 'Inicio', flow: 'Flowtime', pomo: 'Pomodoro' } as const;

	let name = $state('');
	let email = $state('');
	let err = $state('');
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

	function fail(msg: string, field: NonNullable<typeof bad>) {
		err = msg;
		bad = field;
		({ name: nameEl, email: emailEl, cur: curEl, new: nextEl })[field]?.focus();
	}

	function clearErr() {
		err = '';
		bad = null;
	}

	async function saveField(e: SubmitEvent, k: 'name' | 'email') {
		e.preventDefault();
		clearErr();
		if (!app.user) return;
		const v = (k === 'name' ? name : email).trim();
		if (v === app.user[k]) return;
		if (k === 'name' && !v) return fail('Escribe tu nombre', 'name');
		if (k === 'email' && !okEmail(v)) return fail('Correo no válido', 'email');
		try {
			await app.updateMe({ [k]: v });
		} catch (e) {
			return fail(e instanceof Error ? e.message : 'Algo salió mal', k);
		}
		(k === 'name' ? nameEl : emailEl)?.blur();
		app.toast(k === 'name' ? 'Nombre actualizado' : 'Correo actualizado');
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
		if (!cur) return fail('Escribe tu contraseña actual', 'cur');
		if (next.length < 6) return fail('La nueva contraseña necesita al menos 6 caracteres', 'new');
		try {
			await app.changePassword(cur, next);
		} catch (e) {
			return fail(e instanceof Error ? e.message : 'Algo salió mal', 'cur');
		}
		await setPw(false);
		app.toast('Contraseña actualizada');
	}

	function set<K extends keyof Settings>(k: K, v: Settings[K]) {
		app.updateSettings({ [k]: v } as Partial<Settings>);
	}

	function exportCsv() {
		if (app.user && !app.pending.length) {
			// El servidor genera el CSV con todo el historial.
			const a = document.createElement('a');
			a.href = '/api/sessions/export';
			a.download = 'flowtime-historial.csv';
			a.click();
		} else {
			// Sin cuenta (o con sesiones pendientes): se exporta lo que hay en este dispositivo.
			const lines = [
				['modo', 'inicio', 'trabajo_min'],
				...[...app.rows].reverse().map((r) => [r.mode === 'flow' ? 'Flowtime' : 'Pomodoro', new Date(r.start).toISOString(), String(Math.round(r.work / 60000))])
			];
			const a = document.createElement('a');
			a.href = URL.createObjectURL(new Blob([lines.map((l) => l.join(',')).join('\n')], { type: 'text/csv' }));
			a.download = 'flowtime-historial.csv';
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		}
		app.toast(`Historial exportado: ${n} ${n === 1 ? 'sesión' : 'sesiones'}`);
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
		app.toast('Historial borrado');
	}
</script>

<section class="view" aria-labelledby="h-set">
	<header class="top"><h1 id="h-set" tabindex="-1">Configuración</h1></header>
	<div class="cfg">
		<section class="card" aria-labelledby="c-h">
			<h2 id="c-h">Cuenta</h2>
			{#if app.user}
				<div>
					<form class="row" novalidate onsubmit={(e) => saveField(e, 'name')}>
						<label class="row-l" for="s-name"><Icon name="user" />Nombre</label>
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
								<button type="submit" class="ib ok-sm" aria-label="Guardar nombre" title="Guardar nombre"><Icon name="check" /></button>
							{/if}
						</span>
					</form>
					<form class="row" novalidate onsubmit={(e) => saveField(e, 'email')}>
						<label class="row-l" for="s-email"><Icon name="mail" />Correo</label>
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
								<button type="submit" class="ib ok-sm" aria-label="Guardar correo" title="Guardar correo"><Icon name="check" /></button>
							{/if}
						</span>
					</form>
					<div class="row">
						<span class="row-l"><Icon name="lock" />Contraseña</span>
						{#if !pwOpen}
							<button type="button" class="btn" aria-expanded="false" aria-controls="pw-form" bind:this={pwToggle} onclick={() => setPw(true)}>Cambiar</button>
						{/if}
					</div>
					{#if pwOpen}
						<form class="pw" id="pw-form" novalidate onsubmit={savePw}>
							<label class={['field', bad === 'cur' && 'bad']}>
								<Icon name="lock" /><span class="sr">Contraseña actual</span>
								<input type="password" placeholder="Actual" autocomplete="current-password" bind:this={curEl} bind:value={cur} oninput={clearErr} />
							</label>
							<label class={['field', bad === 'new' && 'bad']}>
								<Icon name="lock" /><span class="sr">Contraseña nueva</span>
								<input type="password" placeholder="Nueva" autocomplete="new-password" bind:this={nextEl} bind:value={next} oninput={clearErr} />
							</label>
							<div class="row-actions end">
								<button type="button" class="btn ghost" onclick={() => setPw(false)}>Cancelar</button>
								<button type="submit" class="btn primary">Guardar</button>
							</div>
						</form>
					{/if}
					{#if err}<p class="err pad" role="alert">{err}</p>{/if}
				</div>
			{:else}
				<div class="row">
					<span class="row-l"><Icon name="user" />Sin sesión</span>
					<button type="button" class="btn primary" onclick={() => (ui.auth = true)}>Iniciar sesión</button>
				</div>
			{/if}
		</section>

		<section class="card" aria-labelledby="g-h">
			<h2 id="g-h">General</h2>
			<div class="row">
				<label class="row-l" for="pref-lang"><Icon name="globe" />Idioma</label>
				<span class="sel">
					<select
						id="pref-lang"
						value={app.settings.lang}
						onchange={(e) => {
							const v = e.currentTarget.value as Settings['lang'];
							set('lang', v);
							app.toast(`Idioma: ${LANGS[v]}`);
						}}
					>
						{#each Object.entries(LANGS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
					</select>
					<Icon name="chev" />
				</span>
			</div>
			<div class="row">
				<label class="row-l" for="pref-start"><Icon name="home" />Pantalla al abrir</label>
				<span class="sel">
					<select
						id="pref-start"
						value={app.settings.start_view}
						onchange={(e) => {
							const v = e.currentTarget.value as Settings['start_view'];
							set('start_view', v);
							app.toast(`Se abrirá en ${VIEWS[v]}`);
						}}
					>
						{#each Object.entries(VIEWS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
					</select>
					<Icon name="chev" />
				</span>
			</div>
			<div class="row">
				<span class="row-l" id="week-l"><Icon name="cal" />Inicio de semana</span>
				<div class="seg" role="radiogroup" aria-labelledby="week-l">
					<button type="button" role="radio" aria-checked={app.settings.week_start === 'mon'} onclick={() => set('week_start', 'mon')}>Lunes</button>
					<button type="button" role="radio" aria-checked={app.settings.week_start === 'sun'} onclick={() => set('week_start', 'sun')}>Domingo</button>
				</div>
			</div>
			<div class="row">
				<span class="row-l" id="fmt-l"><Icon name="clock" />Formato de hora</span>
				<div class="seg" role="radiogroup" aria-labelledby="fmt-l">
					<button type="button" role="radio" aria-checked={!app.settings.h12} onclick={() => set('h12', false)}>24 h</button>
					<button type="button" role="radio" aria-checked={app.settings.h12} onclick={() => set('h12', true)}>12 h</button>
				</div>
			</div>
		</section>

		<section class="card" aria-labelledby="t-h">
			<h2 id="t-h">Temporizadores</h2>
			<label class="row">
				<span class="row-l"><Icon name="sec" />Segundos en Flowtime</span>
				<input type="checkbox" role="switch" class="switch" checked={app.settings.show_seconds} onchange={(e) => set('show_seconds', e.currentTarget.checked)} />
			</label>
			<label class="row">
				<span class="row-l"><Icon name="auto" />Encadenar fases en Pomodoro</span>
				<input type="checkbox" role="switch" class="switch" checked={app.settings.chain_phases} onchange={(e) => set('chain_phases', e.currentTarget.checked)} />
			</label>
		</section>

		<section class="card" aria-labelledby="d-h">
			<h2 id="d-h">Datos</h2>
			<div class="row">
				<span class="row-l"><Icon name="db" /><span>Historial<small>{n === 1 ? '1 sesión' : `${n} sesiones`}</small></span></span>
				<div class="row-actions">
					<button type="button" class="btn" disabled={!n} onclick={exportCsv}><Icon name="down" />CSV</button>
					<button type="button" class={['btn danger', armed && 'armed']} disabled={!n} onclick={clear}>{armed ? 'Confirmar' : 'Borrar'}</button>
				</div>
			</div>
		</section>
	</div>
</section>
