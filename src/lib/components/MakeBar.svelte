<script>
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Download from '@lucide/svelte/icons/download';
	import FormError from './FormError.svelte';
	import Progress from './Progress.svelte';
	import { money } from '#lib/money.js';
	import { slug } from '#lib/slug.js';

	// The one button that makes the whole video, always within reach, with what it is doing.
	let { studio, missing, step, failure, brandName } = $props();

	const video = $derived(studio?.video);
	const activity = $derived(studio?.activity);
	// The AI clips still to be made, at today's prices
	const due = $derived((studio?.shots ?? []).flatMap((shot, index) => (shot.payment?.state === 'due' ? [{ number: index + 1, usd: shot.payment.price?.usd ?? 0 }] : [])));
	const clips = $derived(due.reduce((total, shot) => total + shot.usd, 0));
	// The voice is only paid for while it has not been made
	const voiced = $derived((studio?.shots ?? []).some((shot) => shot.seconds));
	const names = $derived(
		due.length === 1
			? `Shot ${due[0].number} has`
			: `Shots ${due
					.slice(0, -1)
					.map((shot) => shot.number)
					.join(', ')} and ${due.at(-1)?.number} have`
	);
	const checking = $derived(step === 'render' || step === 'redo');
	const problem = $derived(failure || studio?.error);
</script>

<div class="dock">
	<div>
		{#if activity}
			<Progress label="Step {activity.step} of {activity.steps} · {activity.label}" fraction={activity.fraction} />
		{:else}
			<div class="flex flex-wrap items-center justify-between gap-4">
				<div class="min-w-0 flex-1">
					{#if problem}
						<FormError message={problem} />
					{:else if missing}
						<p class="font-medium">{missing}</p>
					{:else if video?.upToDate}
						<p class="flex items-center gap-2 font-medium text-done">
							<span class="size-2 shrink-0 rounded-full bg-done"></span>
							Your video is ready
						</p>
					{:else}
						<p class="font-medium">{video ? 'Your changes are not in the video yet' : 'Ready to make your video'}</p>
						<p class="hint mt-1">
							{due.length
								? `${names} no AI video yet: about ${money(clips)}${voiced ? '' : ', plus the voice'}. `
								: 'Nothing here needs a new AI video, so updating is free. '}Captions, music and style changes never cost anything. You see the price before anything is paid.
						</p>
					{/if}
				</div>
				{#if video?.upToDate}
					<a class="btn btn-primary h-12 px-6 max-md:w-full" href="/files/{video.file}" download="{slug(brandName)}-{video.id}.mp4">
						<Download />
						Download MP4
					</a>
				{:else}
					<button class="btn btn-primary h-12 px-6 max-md:w-full" formaction="?/render" disabled={Boolean(missing) || Boolean(step)}>
						<Clapperboard />
						{checking ? 'Checking' : video ? 'Update video' : 'Make video'}
					</button>
				{/if}
			</div>
		{/if}
	</div>
</div>
