<script>
	import CircleAlert from '@lucide/svelte/icons/circle-alert';

	let { message, class: extra = '' } = $props();
</script>

<p class={['flex items-center gap-2 text-danger', extra]} role="alert">
	<CircleAlert class="text-danger" />
	{message}
</p>
