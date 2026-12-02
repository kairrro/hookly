<script>
	import { page } from '$app/state';
	import Studio from '#lib/components/Studio.svelte';

	let { data } = $props();
</script>

<!-- Switching to another ad starts the editor afresh. -->
{#key page.url.searchParams.get('ad')}
	<Studio {data} />
{/key}
