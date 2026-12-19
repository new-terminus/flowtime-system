<script lang="ts">
	import Toasts from '#lib/components/Toasts.svelte';

	// Páginas sin sesión: presentación, Entrar y Crear cuenta. Si llega aquí alguien con sesión,
	// el servidor ya lo ha redirigido a la app (hooks.server.ts). Los avisos (p. ej. "Sesión
	// cerrada") usan la misma pila que en la app.
	let { children } = $props();
</script>

<div class="pub">
	{@render children()}
	<Toasts />
</div>
