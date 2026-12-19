<script lang="ts">
	// Vista del sistema para la presentación: una ventana de la app con la barra lateral (los
	// módulos arriba, Configuración y Mi cuenta abajo), los dos relojes de Flowtime, el gráfico
	// semanal de Inicio y el anillo de Pomodoro. Todo con los estilos reales y datos fijos, así
	// que se ve nítida a cualquier tamaño y sigue el idioma. Es una imagen: un solo nombre
	// accesible y nada enfocable dentro.
	import Icon from '#lib/components/Icon.svelte';
	import ShowClock from './ShowClock.svelte';
	import ShowWeek from './ShowWeek.svelte';
	import ShowPomo from './ShowPomo.svelte';
	import { FLOW } from './sample.ts';
	import { i18n } from '#lib/i18n.svelte.ts';

	const t = $derived(i18n.t);
</script>

<div class="frame showcase" role="img" aria-label={t.previewLabel}>
	<div class="frame-rail" aria-hidden="true">
		<span class="frame-brand">F</span>
		<span class="tile"><Icon name="home" /></span>
		<span class="tile cur"><Icon name="flow" /><span class="live run"></span></span>
		<span class="tile"><Icon name="pomo" /><span class="live"></span></span>
		<span class="frame-gap"></span>
		<span class="tile"><Icon name="set" /></span>
		<span class="tile acct">N</span>
	</div>
	<div class="frame-body" aria-hidden="true">
		<p class="frame-title">Flowtime</p>
		<div class="frame-grid">
			<ShowClock phase="work" ms={FLOW.work} goal={FLOW.pair.work} on />
			<ShowClock phase="rest" ms={FLOW.rest} goal={FLOW.pair.rest} />
			<ShowWeek />
			<ShowPomo bar={false} />
		</div>
	</div>
</div>
