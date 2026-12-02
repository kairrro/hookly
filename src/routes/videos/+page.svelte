<script>
	import Video from '@lucide/svelte/icons/video';
	import FinishedAds from '#lib/components/FinishedAds.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';

	let { data } = $props();
</script>

<PageHeader title="Videos" text="Every ad you have finished. Play them here, or open one to change it." icon={Video} />
<FinishedAds ads={data.ads} brandName={data.name} />
