<script>
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Download from '@lucide/svelte/icons/download';
	import Empty from './Empty.svelte';
	import { slug } from '#lib/slug.js';

	let { ads, brandName } = $props();

	// Stored in UTC
	const day = (stamp) => new Date(`${stamp.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
</script>

<div class="mt-6">
	{#if ads.length}
		<section class="panel">
			<h2 class="subheading">Finished ads</h2>
			<ul class="mt-6 grid grid-cols-4 gap-4 max-md:grid-cols-2">
				{#each ads as ad (ad.id)}
					<li class="flex min-w-0 flex-col gap-2">
						<a class="card block overflow-hidden" href="/?ad={ad.id}" aria-label="Open ad: {ad.hook}">
							<img class="aspect-9/16 w-full object-cover" src="/files/{ad.thumbnail}" alt="" />
						</a>
						<p class="line-clamp-2 text-xs">{ad.hook || 'No script'}</p>
						<p class="hint tabular-nums">{ad.duration.toFixed(1)} s · {day(ad.createdAt)}</p>
						<a class="btn btn-small mt-auto" href="/files/{ad.file}" download="{slug(brandName)}-{ad.videoId}.mp4">
							<Download />
							Download
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<Empty title="No finished ads yet" text="An ad appears here once its video is generated." icon={Clapperboard}>
			<a class="btn" href="/">Make an ad</a>
		</Empty>
	{/if}
</div>
