<script>
	// A pop-up that must be answered, shown while `open` holds what it asks about.
	// Buttons inside it submit the form it sits in.
	let { open, label, onclose, children } = $props();
	let dialog = $state();

	// Runs again for each new question, so it opens even if the browser closed it without telling us yet.
	$effect(() => {
		if (open && !dialog.open) dialog.showModal();
		if (!open && dialog.open) dialog.close();
	});
</script>

<!-- oncancel: the Escape key -->
<dialog bind:this={dialog} class="dialog" aria-label={label} {onclose} oncancel={onclose}>
	{#if open}{@render children()}{/if}
</dialog>
