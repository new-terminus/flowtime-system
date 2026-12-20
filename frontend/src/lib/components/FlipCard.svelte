<script lang="ts">
	let { value }: { value: string } = $props();
	let previous = $state('');
	let last = '';

	$effect.pre(() => {
		previous = last;
		last = value;
	});
</script>

<span class="leaf" aria-hidden="true" style:--size={130 / value.length + 'cqi'}>
	<span class="digits">{value}</span>
	{#if previous}
		{#key value}
			<span class="old-bottom"><span class="digits">{previous}</span></span>
			<span class="old-top"><span class="digits">{previous}</span></span>
			<span class="new-bottom"><span class="digits">{value}</span></span>
		{/key}
	{/if}
</span>

<style>
	.leaf {
		position:relative;
		flex:1;
		aspect-ratio:1;
		container-type:inline-size;
		perspective:50rem;
		background:#202020;
		border-radius:5%;
		color:#bcbcbc;
	}
	.leaf::after {
		content:'';
		position:absolute;
		inset:49.3% 0;
		background:#050505;
	}
	.digits {
		position:absolute;
		inset:0;
		display:grid;
		place-content:center;
		font-size:var(--size);
		font-weight:900;
		font-variant-numeric:tabular-nums;
		line-height:1;
		letter-spacing:-.04em;
		padding-right:.04em;
		transform:scale(.95,1.35);
	}
	.old-top,.old-bottom,.new-bottom {
		display:none;
		position:absolute;
		inset:0;
		background:inherit;
		border-radius:inherit;
		clip-path:inset(50% 0 0);
	}
	@media (prefers-reduced-motion:no-preference) {
		.old-top,.old-bottom,.new-bottom { display:block }
		.old-bottom { animation:conceal 155ms steps(1) forwards }
		.old-top { clip-path:inset(0 0 50%); animation:fold 155ms ease-in forwards }
		.new-bottom { animation:unfold 185ms ease-out 155ms both }
	}
	@keyframes conceal { to { visibility:hidden } }
	@keyframes fold { to { transform:rotateX(-90deg); filter:brightness(.4) } }
	@keyframes unfold { from { transform:rotateX(90deg); filter:brightness(.5) } }
</style>
