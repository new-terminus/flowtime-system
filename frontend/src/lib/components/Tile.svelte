<script lang="ts">
	import Icon from './Icon.svelte';
	let { name }: { name: string } = $props();
</script>

<span class="tile" aria-hidden="true"><Icon {name} /></span>
