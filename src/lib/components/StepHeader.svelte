<script>
	import Check from '@lucide/svelte/icons/check';

	// A numbered step of making an ad, ticked once it is done. children: controls on the right.
	let { number, title, text, done = false, children } = $props();
</script>

<div class="flex flex-wrap items-center justify-between gap-4">
	<div class="flex min-w-0 items-center gap-4">
		<span class={['step', done && 'step-done']}>
			{#if done}<Check /><span class="sr-only">Step {number}, done</span>{:else}{number}{/if}
		</span>
		<div class="min-w-0">
			<h2 class="subheading">{title}</h2>
			{#if text}<p class="hint mt-1">{text}</p>{/if}
		</div>
	</div>
	{#if children}<div class="flex flex-wrap items-center gap-2">{@render children()}</div>{/if}
</div>
