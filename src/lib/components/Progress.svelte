<script>
	// A thin bar; without a fraction it pulses.
	let { label, fraction = null } = $props();
</script>

<div class="w-full" role="status">
	<p class="hint">{label}</p>
	<div class="mt-2 h-1 overflow-hidden rounded-full bg-raised">
		{#if fraction === null}
			<div class="h-full w-1/3 animate-pulse rounded-full bg-accent"></div>
		{:else}
			<div class="h-full rounded-full bg-accent transition-[width] duration-150" style:width="{fraction * 100}%"></div>
		{/if}
	</div>
</div>
