<script>
	import Check from '@lucide/svelte/icons/check';
	import FormError from './FormError.svelte';

	let { form, label = 'Save', children } = $props();
</script>

<div class="flex flex-wrap items-center gap-4">
	<button class="btn btn-primary" disabled={form.state.busy}>{form.state.busy ? 'Saving' : label}</button>
	{@render children?.()}
	{#if form.state.error}
		<FormError message={form.state.error} />
	{:else if form.state.done}
		<span class="flex items-center gap-2 text-done" role="status"><Check class="text-done" />Saved</span>
	{/if}
</div>
