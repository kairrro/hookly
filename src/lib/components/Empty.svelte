<script>
	let { title, text, icon: Icon, children } = $props();
</script>

<div class="flex flex-col items-center rounded-xl border border-line bg-panel px-8 py-16 text-center max-md:px-4">
	<!-- Three 9:16 frames, the middle one carrying the icon -->
	<div class="flex items-center gap-2" aria-hidden="true">
		<div class="h-16 w-9 rounded-lg border border-line bg-canvas"></div>
		<div class="flex h-24 w-14 flex-col items-center justify-center gap-2 rounded-lg border border-line-strong bg-raised">
			<Icon />
			<span class="h-1 w-6 rounded-full bg-line-strong"></span>
			<span class="h-1 w-4 rounded-full bg-line-strong"></span>
		</div>
		<div class="h-16 w-9 rounded-lg border border-line bg-canvas"></div>
	</div>

	<p class="subheading mt-6">{title}</p>
	{#if text}<p class="mt-2 max-w-sm text-muted">{text}</p>{/if}
	{#if children}<div class="mt-6 max-md:w-full">{@render children()}</div>{/if}
</div>
