<script>
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Download from '@lucide/svelte/icons/download';
	import Empty from './Empty.svelte';
	import { slug } from '#lib/slug.js';

	let { ads, brandName } = $props();

	// Starting one video stops any other that is playing.
	function onlyOne(event) {
		for (const video of document.querySelectorAll('video')) if (video !== event.currentTarget) video.pause();
	}

	// Stored in UTC
	const day = (stamp) => new Date(`${stamp.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
</script>

<div class="mt-6">
	{#if ads.length}
		<section class="panel">
			<h2 class="subheading">Finished ads</h2>
			<ul class="mt-6 grid grid-cols-3 gap-6 max-md:grid-cols-1">
				{#each ads as ad (ad.id)}
					<li class="flex min-w-0 flex-col gap-2">
						<!-- Plays here: press play, or use the player's full screen button -->
						<!-- svelte-ignore a11y_media_has_caption (captions are burned into the picture) -->
						<video
							class="card aspect-9/16 w-full overflow-hidden bg-canvas object-contain"
							src="/files/{ad.file}"
							poster="/files/{ad.thumbnail}"
							controls
							playsinline
							preload="none"
							aria-label="Video: {ad.hook}"
							onplay={onlyOne}
						></video>
						<p class="line-clamp-2 text-xs">{ad.hook || 'No script'}</p>
						<p class="hint tabular-nums">{ad.duration.toFixed(1)} s · {day(ad.createdAt)}</p>
						<div class="mt-auto flex flex-wrap gap-2">
							<a class="btn btn-small" href="/?ad={ad.id}">Open</a>
							<a class="btn btn-small" href="/files/{ad.file}" download="{slug(brandName)}-{ad.videoId}.mp4">
								<Download />
								Download
							</a>
						</div>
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
