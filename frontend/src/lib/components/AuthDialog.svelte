<script lang="ts">
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { app } from '#lib/state/app.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import { okEmail } from '#lib/format.ts';

	let dlg: HTMLDialogElement;
	let mode = $state<'in' | 'up'>('up');
	let name = $state('');
	let email = $state('');
	let pass = $state('');
	let err = $state('');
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
		err = '';
		bad = null;
	}

	async function pick(m: 'in' | 'up') {
		setMode(m);
		await tick();
		(m === 'up' ? nameEl : emailEl)?.focus();
	}

	function fail(msg: string, field: 'name' | 'email' | 'pass') {
		err = msg;
		bad = field;
		({ name: nameEl, email: emailEl, pass: passEl })[field]?.focus();
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		err = '';
		bad = null;
		const n = name.trim();
		const m = email.trim();
		if (mode === 'up' && !n) return fail('Escribe tu nombre', 'name');
		if (!okEmail(m)) return fail('Correo no válido', 'email');
		if (pass.length < 6) return fail('La contraseña necesita al menos 6 caracteres', 'pass');
		busy = true;
		try {
			if (mode === 'up') await app.signup(n, m, pass);
			else await app.login(m, pass);
		} catch (e) {
			busy = false;
			const msg = e instanceof Error ? e.message : 'Algo salió mal';
			return fail(msg, /correo/i.test(msg) && !/contraseña/i.test(msg) ? 'email' : 'pass');
		}
		busy = false;
		pass = '';
		ui.auth = false;
		app.toast(`Hola, ${app.user?.name.split(' ')[0] ?? ''}`);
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
			<h2 id="acct-h">Mi cuenta</h2>
			<button type="button" class="ib" aria-label="Cerrar" title="Cerrar" onclick={() => (ui.auth = false)}><Icon name="x" /></button>
		</div>
		<div class="pane">
			<div class="seg wide" role="tablist" aria-label="Acceso">
				<button type="button" role="tab" id="tab-in" aria-controls="auth-form" aria-selected={mode === 'in'} onclick={() => pick('in')}>Entrar</button>
				<button type="button" role="tab" id="tab-up" aria-controls="auth-form" aria-selected={mode === 'up'} onclick={() => pick('up')}>Crear cuenta</button>
			</div>
			<form id="auth-form" novalidate onsubmit={submit}>
				{#if mode === 'up'}
					<label class={['field', bad === 'name' && 'bad']}>
						<Icon name="user" /><span class="sr">Nombre</span>
						<input bind:this={nameEl} bind:value={name} oninput={() => bad === 'name' && (bad = null)} placeholder="Nombre" autocomplete="name" />
					</label>
				{/if}
				<label class={['field', bad === 'email' && 'bad']}>
					<Icon name="mail" /><span class="sr">Correo</span>
					<input bind:this={emailEl} bind:value={email} oninput={() => bad === 'email' && (bad = null)} type="email" placeholder="Correo" autocomplete="email" />
				</label>
				<label class={['field', bad === 'pass' && 'bad']}>
					<Icon name="lock" /><span class="sr">Contraseña</span>
					<input
						bind:this={passEl}
						bind:value={pass}
						oninput={() => bad === 'pass' && (bad = null)}
						type="password"
						placeholder="Contraseña"
						autocomplete={mode === 'in' ? 'current-password' : 'new-password'}
					/>
				</label>
				{#if err}<p class="err" role="alert">{err}</p>{/if}
				<button type="submit" class="btn primary full" disabled={busy}>{mode === 'in' ? 'Entrar' : 'Crear cuenta'}</button>
			</form>
		</div>
	</div>
</dialog>
