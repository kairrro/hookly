<script>
	import EntityDetail from '#lib/components/EntityDetail.svelte';
	import FaceGenerator from '#lib/components/FaceGenerator.svelte';
	import VoiceTest from '#lib/components/VoiceTest.svelte';
	import { kinds } from '#lib/config.js';

	let { data } = $props();
</script>

{#key data.record.id}
	<EntityDetail kind="people" record={data.record} images={data.images} fields={data.fields}>
		{#snippet actions()}
			<VoiceTest />
		{/snippet}
		{#snippet imageActions()}
			{#if data.images.length < kinds.people.images.max}
				<FaceGenerator count={data.images.length} />
			{/if}
		{/snippet}
	</EntityDetail>
{/key}
