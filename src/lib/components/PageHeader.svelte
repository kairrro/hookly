<script>
	// The title of a page, with an icon tile, a line about it, and its actions on the right.
	let { title, text, icon: Icon, children } = $props();
</script>

<header class="flex min-h-12 flex-wrap items-center justify-between gap-4">
	<div class="flex min-w-0 items-center gap-4">
		{#if Icon}<span class="tile size-12"><Icon /></span>{/if}
		<div class="min-w-0">
			<h1 class="heading break-words">{title}</h1>
			{#if text}<p class="mt-1 text-muted">{text}</p>{/if}
		</div>
	</div>
	{#if children}<div class="flex flex-wrap items-center gap-4 max-md:w-full">{@render children()}</div>{/if}
</header>
