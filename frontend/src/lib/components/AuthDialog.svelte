<script lang="ts">
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { okEmail } from '#lib/format.ts';
	import { errorText, i18n } from '#lib/i18n.svelte.ts';
	import { ApiError } from '#lib/api.ts';

	const t = $derived(i18n.t);

	let dlg: HTMLDialogElement;
	let mode = $state<'in' | 'up'>('up');
	let name = $state('');
	let email = $state('');
	let pass = $state('');
	/** Código del error mostrado (se traduce al pintarlo, así sigue el idioma actual). */
	let err = $state<unknown>(null);
	let bad = $state<'name' | 'email' | 'pass' | null>(null);
	let busy = $state(false);
	let nameEl = $state<HTMLInputElement>();
	let emailEl = $state<HTMLInputElement>();
	let passEl = $state<HTMLInputElement>();

	// Abre y cierra el <dialog> según ui.auth.
	$effect(() => {
		if (ui.auth && !dlg.open) open();
		else if (!ui.auth && dlg.open) dlg.close();
	});

	async function open() {
		// Como la maqueta: tras cerrar sesión se ofrece "Entrar" con el correo relleno.
		if (app.lastEmail) {
			setMode('in');
			if (!email) email = app.lastEmail;
		} else setMode('up');
		dlg.showModal();
		await tick();
		(mode === 'up' ? nameEl : email ? passEl : emailEl)?.focus();
	}

	function setMode(m: 'in' | 'up') {
		mode = m;
		pass = '';
		err = null;
		bad = null;
	}

	async function pick(m: 'in' | 'up') {
		setMode(m);
		await tick();
		(m === 'up' ? nameEl : emailEl)?.focus();
	}

	function fail(code: unknown, field: 'name' | 'email' | 'pass') {
		err = typeof code === 'string' ? { code } : code;
		bad = field;
		({ name: nameEl, email: emailEl, pass: passEl })[field]?.focus();
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		err = null;
		bad = null;
		const n = name.trim();
		const m = email.trim();
		if (mode === 'up' && !n) return fail('name_required', 'name');
		if (!okEmail(m)) return fail('invalid_email', 'email');
		if (pass.length < 6) return fail('password_too_short', 'pass');
		busy = true;
		try {
			if (mode === 'up') await app.signup(n, m, pass);
			else await app.login(m, pass);
		} catch (e) {
			busy = false;
			const code = e instanceof ApiError ? e.code : '';
			return fail(e, code === 'email_taken' || code === 'invalid_email' ? 'email' : code === 'name_required' || code === 'name_too_long' ? 'name' : 'pass');
		}
		busy = false;
		pass = '';
		ui.auth = false;
		const first = app.user?.name.split(' ')[0] ?? '';
		app.toast(() => i18n.t.hello(first));
	}
</script>

<dialog
	class="sheet"
	id="acct"
	aria-labelledby="acct-h"
	bind:this={dlg}
	onclose={() => (ui.auth = false)}
	onclick={(e) => {
		if (e.target === dlg) ui.auth = false;
	}}
>
	<div class="sheet-body">
		<div class="sheet-head">
			<h2 id="acct-h">{t.myAccount}</h2>
			<button type="button" class="ib" aria-label={t.close} title={t.close} onclick={() => (ui.auth = false)}><Icon name="x" /></button>
		</div>
		<div class="pane">
			<div class="seg wide" role="tablist" aria-label={t.access}>
				<button type="button" role="tab" id="tab-in" aria-controls="auth-form" aria-selected={mode === 'in'} onclick={() => pick('in')}>{t.signIn}</button>
				<button type="button" role="tab" id="tab-up" aria-controls="auth-form" aria-selected={mode === 'up'} onclick={() => pick('up')}>{t.signUp}</button>
			</div>
			<form id="auth-form" novalidate onsubmit={submit}>
				{#if mode === 'up'}
					<label class={['field', bad === 'name' && 'bad']}>
						<Icon name="user" /><span class="sr">{t.name}</span>
						<input bind:this={nameEl} bind:value={name} oninput={() => bad === 'name' && (bad = null)} placeholder={t.name} autocomplete="name" />
					</label>
				{/if}
				<label class={['field', bad === 'email' && 'bad']}>
					<Icon name="mail" /><span class="sr">{t.email}</span>
					<input bind:this={emailEl} bind:value={email} oninput={() => bad === 'email' && (bad = null)} type="email" placeholder={t.email} autocomplete="email" />
				</label>
				<label class={['field', bad === 'pass' && 'bad']}>
					<Icon name="lock" /><span class="sr">{t.password}</span>
					<input
						bind:this={passEl}
						bind:value={pass}
						oninput={() => bad === 'pass' && (bad = null)}
						type="password"
						placeholder={t.password}
						autocomplete={mode === 'in' ? 'current-password' : 'new-password'}
					/>
				</label>
				{#if err}<p class="err" role="alert">{errorText(err)}</p>{/if}
				<button type="submit" class="btn primary full" disabled={busy}>{mode === 'in' ? t.signIn : t.signUp}</button>
			</form>
		</div>
	</div>
</dialog>
