<script lang="ts">
	// Páginas Entrar (/entrar) y Crear cuenta (/registro): formulario centrado con etiquetas
	// reales, validación en el cliente y errores de la API traducidos por su código. Al terminar
	// se va a `next` (solo rutas internas de la app) o a la "Pantalla al abrir".
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import PubHeader from './PubHeader.svelte';
	import ShowClock from './ShowClock.svelte';
	import ShowWeek from './ShowWeek.svelte';
	import { FLOW } from './sample.ts';
	import { app } from '#lib/state/app.svelte.ts';
	import { okEmail } from '#lib/format.ts';
	import { ApiError } from '#lib/api.ts';
	import { errorText, i18n } from '#lib/i18n.svelte.ts';
	import { safeNext, startPath } from '#lib/routes.ts';

	let { mode }: { mode: 'in' | 'up' } = $props();

	type Field = 'name' | 'email' | 'pass';

	const t = $derived(i18n.t);
	const up = $derived(mode === 'up');
	const next = $derived(safeNext(page.url.searchParams.get('next')));
	/** Enlace a la otra página conservando `next`. */
	const other = $derived((up ? '/entrar' : '/registro') + (next ? `?next=${encodeURIComponent(next).replace(/%2F/gi, '/')}` : ''));

	let name = $state('');
	// Tras cerrar sesión se ofrece Entrar con el último correo, como en la maqueta.
	let email = $state(app.lastEmail);
	let pass = $state('');
	let show = $state(false);
	let busy = $state(false);
	/** Error mostrado (se traduce al pintarlo, así sigue el idioma) y campo al que pertenece. */
	let err = $state<unknown>(null);
	let bad = $state<Field | null>(null);
	let els: Record<Field, HTMLInputElement | undefined> = $state({ name: undefined, email: undefined, pass: undefined });

	onMount(() => {
		(up ? els.name : email ? els.pass : els.email)?.focus();
	});

	async function fail(code: unknown, field: Field | null) {
		err = typeof code === 'string' ? { code } : code;
		bad = field;
		await tick();
		if (field) els[field]?.focus();
	}

	function clear(f: Field) {
		if (bad === f || !bad) {
			err = null;
			bad = null;
		}
	}

	/** Campo al que corresponde un código de error de la API. */
	function fieldOf(code: string): Field | null {
		if (code === 'name_required' || code === 'name_too_long') return 'name';
		if (code === 'email_taken' || code === 'invalid_email') return 'email';
		if (code === 'password_too_short' || code === 'invalid_credentials') return 'pass';
		return null;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		err = null;
		bad = null;
		const n = name.trim();
		const m = email.trim();
		if (up && !n) return fail('name_required', 'name');
		if (!okEmail(m)) return fail('invalid_email', 'email');
		if (!up && !pass) return fail('password_required', 'pass');
		if (up && pass.length < 6) return fail('password_too_short', 'pass');
		busy = true;
		try {
			if (up) await app.signup(n, m, pass);
			else await app.login(m, pass);
		} catch (e) {
			busy = false;
			return fail(e, e instanceof ApiError ? fieldOf(e.code) : null);
		}
		await goto(next ?? startPath(app.settings.start_view), { replaceState: true });
		busy = false;
		const first = app.user?.name.split(' ')[0] ?? '';
		app.toast(() => i18n.t.hello(first));
	}

	const describe = (f: Field, extra = '') => [extra, bad === f && err ? 'auth-err' : ''].filter(Boolean).join(' ') || undefined;
</script>

<svelte:head>
	<title>{up ? t.signUp : t.signIn} · Flowtime</title>
</svelte:head>

<PubHeader />
<main class="pub-page auth">
	<section class="auth-card" aria-labelledby="auth-h">
		<h1 id="auth-h" tabindex="-1">{up ? t.signUp : t.signIn}</h1>
		<p class="auth-sub">{up ? t.signUpSub : t.signInSub}</p>
		<form id="auth-form" novalidate onsubmit={submit} aria-busy={busy}>
			{#if up}
				<div class="fld">
					<label for="f-name">{t.name}</label>
					<div class={['field', bad === 'name' && 'bad']}>
						<Icon name="user" />
						<input
							id="f-name"
							name="name"
							autocomplete="name"
							placeholder={t.namePh}
							bind:this={els.name}
							bind:value={name}
							aria-invalid={bad === 'name'}
							aria-describedby={describe('name')}
							oninput={() => clear('name')}
						/>
					</div>
				</div>
			{/if}
			<div class="fld">
				<label for="f-email">{t.email}</label>
				<div class={['field', bad === 'email' && 'bad']}>
					<Icon name="mail" />
					<input
						id="f-email"
						name="email"
						type="email"
						inputmode="email"
						autocomplete="email"
						spellcheck="false"
						placeholder={t.emailPh}
						bind:this={els.email}
						bind:value={email}
						aria-invalid={bad === 'email'}
						aria-describedby={describe('email')}
						oninput={() => clear('email')}
					/>
				</div>
			</div>
			<div class="fld">
				<label for="f-pass">{t.password}</label>
				<div class={['field', bad === 'pass' && 'bad']}>
					<Icon name="lock" />
					<input
						id="f-pass"
						name="password"
						type={show ? 'text' : 'password'}
						autocomplete={up ? 'new-password' : 'current-password'}
						minlength={up ? 6 : undefined}
						bind:this={els.pass}
						bind:value={pass}
						aria-invalid={bad === 'pass'}
						aria-describedby={describe('pass', up ? 'pw-hint' : '')}
						oninput={() => clear('pass')}
					/>
					<button
						type="button"
						class="ib eye"
						id="pw-toggle"
						aria-label={show ? t.hidePassword : t.showPassword}
						title={show ? t.hidePassword : t.showPassword}
						aria-pressed={show}
						aria-controls="f-pass"
						onclick={() => (show = !show)}
					>
						<Icon name={show ? 'eye-off' : 'eye'} />
					</button>
				</div>
				{#if up}<p class="hint" id="pw-hint">{t.passwordHint}</p>{/if}
			</div>
			{#if err}<p class="err" id="auth-err" role="alert">{errorText(err)}</p>{/if}
			<button type="submit" class="btn primary full lg" disabled={busy}>
				{#if busy}<span class="spin" aria-hidden="true"></span>{up ? t.signingUp : t.signingIn}{:else}{up ? t.signUp : t.signIn}{/if}
			</button>
		</form>
		<p class="auth-alt">
			{up ? t.haveAccount : t.noAccount}
			<a href={other} id="auth-other">{up ? t.signIn : t.signUp}</a>
		</p>
	</section>
	<div class="auth-side" aria-hidden="true">
		<div class="frame auth-frame">
			<p class="auth-quote">{t.authAside}</p>
			<div class="auth-clocks">
				<ShowClock phase="work" ms={FLOW.work} goal={FLOW.pair.work} on actions={false} />
				<ShowClock phase="rest" ms={FLOW.rest} goal={FLOW.pair.rest} actions={false} />
			</div>
			<ShowWeek />
		</div>
	</div>
</main>
