<script>
	import EntityList from '#lib/components/EntityList.svelte';

	let { data } = $props();
</script>

<EntityList kind="people" records={data.records} />
