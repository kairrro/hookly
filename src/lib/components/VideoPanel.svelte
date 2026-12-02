<script>
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Download from '@lucide/svelte/icons/download';
	import FileArchive from '@lucide/svelte/icons/file-archive';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { tick } from 'svelte';
	import Choices from './Choices.svelte';
	import StepHeader from './StepHeader.svelte';
	import TextStyle from './TextStyle.svelte';
	import { slug } from '#lib/slug.js';

	// The video with its captions shown live, as they will be exported, and the settings of captions and music.
	let {
		studio,
		tracks,
		fonts,
		brandName,
		fallback,
		styles = $bindable(),
		drafts = $bindable(),
		captionsOn = $bindable(),
		music = $bindable(),
		onchange,
		oninput
	} = $props();

	const tabs = [
		{ value: 'captions', label: 'Captions' },
		{ value: 'music', label: 'Music' }
	];

	const video = $derived(studio?.video);
	const preview = $derived(studio?.preview);
	const still = $derived(studio?.shots[0]?.image ?? fallback);
	let tab = $state('captions');
	let player = $state();
	let time = $state(0);

	// Text pictures change after a save; the old ones stay up until the new ones have loaded.
	let layers = $state([]);
	let broken = $state(false);
	$effect(() => {
		const next = preview?.layers ?? [];
		let outdated = false;
		const load = ({ src }) =>
			new Promise((done) => {
				const image = new Image();
				image.onload = () => done(true);
				image.onerror = () => done(false);
				image.src = src;
			});
		Promise.all(next.map(load)).then((loaded) => {
			if (outdated) return;
			broken = loaded.includes(false);
			layers = next.filter((_, index) => loaded[index]);
		});
		return () => (outdated = true);
	});

	const onScreen = ({ start, end }) => time >= start && time < end;

	// Shows the moment a caption is up, so it can be seen while it is edited.
	function seek(start) {
		player?.pause();
		time = start + 0.01;
	}

	function restore(caption) {
		drafts[caption.key] = caption.original;
		tick().then(onchange);
	}
</script>

<section class="panel">
	<StepHeader number={4} title="Video" text="Captions and music. The preview shows them as they'll be exported." done={video?.upToDate} />
	<input type="hidden" name="videoOptions" value="1" />

	<div class="mt-6 flex items-start gap-8 max-md:flex-col">
		<!-- Stays in sight while the settings beside it scroll. -->
		<figure class="sticky top-6 w-72 shrink-0 max-md:static max-md:mx-auto">
			<div class="frame">
				{#if preview?.video}
					<!-- Full screen would leave the text behind, so it is turned off. -->
					<!-- svelte-ignore a11y_media_has_caption (the captions are drawn over it) -->
					<video
						class="size-full object-cover"
						src={preview.video}
						preload="auto"
						controls
						controlslist="nofullscreen noremoteplayback"
						disablepictureinpicture
						playsinline
						bind:this={player}
						bind:currentTime={time}
					></video>
				{:else if still}
					<img class="size-full object-cover" src="/files/{still}" alt="" />
				{/if}
				{#each layers as layer (layer.src)}
					<img class={['pointer-events-none absolute inset-0 size-full', !onScreen(layer) && 'invisible']} src={layer.src} alt="" />
				{/each}
				<span class="badge absolute top-2 left-2">Preview</span>
			</div>
			<figcaption class="hint mt-2 text-center">
				{#if broken}
					The text preview could not be drawn.
				{:else if preview?.video}
					Plays as the exported video will look.
				{:else}
					Plays once the voice is made.
				{/if}
			</figcaption>
		</figure>

		<div class="flex min-w-0 flex-1 flex-col gap-6 max-md:w-full">
			<Choices label="Video settings" name="videoTab" variant="segment" items={tabs} bind:value={tab} />

			<!-- Every tab stays in the page, so all of it is saved with the form. -->
			<div class={['flex flex-col gap-6', tab !== 'captions' && 'hidden']}>
				<label class="flex cursor-pointer items-center gap-2 font-medium">
					<input class="size-4 accent-accent" type="checkbox" name="captionsOn" bind:checked={captionsOn} {onchange} />
					Show captions
				</label>
				<div class={['flex flex-col gap-6', !captionsOn && 'hidden']}>
					<div>
						<p class="label">Words</p>
						{#if preview?.captions.length}
							<ol class="flex max-h-64 flex-col gap-1 overflow-y-auto">
								{#each preview.captions as caption (caption.key)}
									{@const text = drafts[caption.key] ?? caption.text}
									<li class={['flex items-center gap-2 rounded-lg border p-1', onScreen(caption) ? 'border-accent bg-raised' : 'border-transparent']}>
										<button
											class="hint w-12 shrink-0 cursor-pointer text-left tabular-nums hover:text-ink"
											type="button"
											aria-label="Show the caption at {caption.start.toFixed(1)} s"
											onclick={() => seek(caption.start)}
										>
											{caption.start.toFixed(1)} s
										</button>
										<input
											class="input h-8"
											name="caption:{caption.key}"
											maxlength="200"
											aria-label="Caption at {caption.start.toFixed(1)} s"
											autocomplete="off"
											value={text}
											onfocus={() => seek(caption.start)}
											oninput={(event) => {
												drafts[caption.key] = event.currentTarget.value;
												oninput();
											}}
											{onchange}
										/>
										{#if text !== caption.original}
											<button class="btn btn-small btn-icon shrink-0" type="button" aria-label="Back to the spoken words" title="Back to the spoken words" onclick={() => restore(caption)}>
												<RotateCcw />
											</button>
										{/if}
									</li>
								{/each}
							</ol>
							<p class="hint mt-2">Change any caption, or clear one to hide it.</p>
						{:else}
							<p class="hint">The captions appear here once the voice is made. Press Make video.</p>
						{/if}
					</div>
					<div class="border-t border-line pt-6">
						<TextStyle kind="caption" {fonts} bind:values={styles} {onchange} {oninput} />
					</div>
				</div>
			</div>

			<div class={[tab !== 'music' && 'hidden']}>
				<label class="block">
					<span class="label">Music</span>
					<span class="relative block">
						<select class="input" name="music" bind:value={music} {onchange}>
							<option value="">No music</option>
							{#each tracks as track (track)}
								<option value={track}>{track}</option>
							{/each}
						</select>
						<ChevronDown class="pointer-events-none absolute top-3 right-4" />
					</span>
					<span class="hint mt-2 block">
						{#if tracks.length}
							Played quietly under the voice.
						{:else}
							No audio files in your music folder. <a class="text-ink underline underline-offset-4" href="/settings">Settings</a>
						{/if}
					</span>
				</label>
			</div>

			<p class="hint">
				Fonts, looks and sizes apply to all your videos.
				<a class="text-ink underline underline-offset-4" href="/settings#fonts">Add a font</a>
			</p>

			{#if video}
				<div class="flex flex-col items-start gap-4 border-t border-line pt-6">
					<p class={['flex items-center gap-2 text-xs font-medium', video.upToDate ? 'text-done' : 'text-muted']}>
						<span class={['size-2 shrink-0 rounded-full', video.upToDate ? 'bg-done' : 'border border-muted']}></span>
						{video.upToDate ? 'Up to date' : 'The download is out of date. Update the video to include your changes.'}
					</p>
					<div class="flex flex-wrap gap-2">
						<a class="btn" href="/files/{video.file}" download="{slug(brandName)}-{video.id}.mp4">
							<Download />
							Download MP4
						</a>
						<a class="btn" href="/export/{video.id}" download>
							<FileArchive />
							Export for CapCut
						</a>
					</div>
					<p class="hint">The CapCut zip holds the clips, voiceover, captions and music.</p>
				</div>
			{/if}
		</div>
	</div>
</section>
