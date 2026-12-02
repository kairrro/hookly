<script>
	import EntityDetail from '#lib/components/EntityDetail.svelte';
	import VoiceTest from '#lib/components/VoiceTest.svelte';

	let { data } = $props();
</script>

{#key data.record.id}
	<EntityDetail kind="people" record={data.record} images={data.images} fields={data.fields}>
		{#snippet actions()}
			<VoiceTest />
		{/snippet}
	</EntityDetail>
{/key}
