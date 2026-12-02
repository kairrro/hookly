<script>
	let { label, confirm = 'Click again to delete', icon: Icon, iconOnly = false, class: extra = '', onconfirm, ...rest } = $props();
	let armed = $state(false);
	const compact = $derived(iconOnly && !armed);

	$effect(() => {
		if (!armed) return;
		const timer = setTimeout(() => (armed = false), 4000);
		return () => clearTimeout(timer);
	});

	function onclick(event) {
		// event.detail < 2 stops a double click from confirming itself
		if (armed && event.detail < 2) {
			if (onconfirm) {
				armed = false;
				onconfirm();
			}
			return;
		}
		event.preventDefault();
		armed = true;
	}
</script>

<button
	{...rest}
	class={['btn', armed && 'btn-danger', compact && 'btn-icon', extra]}
	aria-label={compact ? label : undefined}
	title={compact ? label : undefined}
	{onclick}
>
	{#if Icon}<Icon />{/if}
	{#if armed}{confirm}{:else if !iconOnly}{label}{/if}
</button>
