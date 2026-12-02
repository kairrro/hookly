<script>
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Film from '@lucide/svelte/icons/film';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Choices from './Choices.svelte';
	import Empty from './Empty.svelte';
	import ExtraFiles from './ExtraFiles.svelte';
	import StepHeader from './StepHeader.svelte';
	import { defaultAction, defaultClipPrompt, motions, shotTypes, videoSizes } from '#lib/config.js';
	import { money, perSecond } from '#lib/money.js';

	let {
		productPhoto,
		shots,
		photos,
		faces,
		files,
		models,
		clipModel,
		clipResolution,
		onresolution,
		clipPrompt,
		adId,
		adding,
		prompts = $bindable(),
		onprompt,
		onpromptdone,
		disabled,
		busy,
		onchoose,
		onmodel,
		onclipprompt,
		onremove,
		onwrite
	} = $props();

	const states = {
		new: { label: 'Not made', dot: 'border border-muted', action: 'Make' },
		changed: { label: 'Changed', dot: 'border border-muted', action: 'Redo' },
		queued: { label: 'Waiting', dot: 'animate-pulse bg-muted', action: 'Waiting' },
		running: { label: 'Rendering', dot: 'animate-pulse bg-accent', action: 'Rendering' },
		generating: { label: 'Generating', dot: 'animate-pulse bg-accent', action: 'Generating' },
		ready: { label: 'Ready', dot: 'bg-done', action: 'Redo' },
		failed: { label: 'Failed', dot: 'bg-danger', action: 'Retry' }
	};
	const working = (shot) => ['queued', 'running', 'generating'].includes(shot.status);
	const ready = $derived(shots.length > 0 && shots.every((shot) => shot.status === 'ready'));
	const aiVideo = $derived(shots.some((shot) => shot.type !== 'product'));

	// The shots are folded away behind one line, since the video in step 4 is the one output that matters. They are
	// hidden rather than removed, so what is typed in them is still saved with the form.
	let open = $state(false);
	const failed = $derived(shots.filter((shot) => shot.status === 'failed'));
	const made = $derived(shots.filter((shot) => shot.status === 'ready').length);
	const aiCount = $derived(shots.filter((shot) => shot.type !== 'product').length);
	const kinds = $derived(
		[aiCount && `${aiCount} AI video${aiCount === 1 ? '' : 's'}`, shots.length > aiCount && `${shots.length - aiCount} product`].filter(Boolean).join(', ')
	);
	const overall = $derived(
		failed.length
			? { dot: 'bg-danger', text: `${failed.length} failed` }
			: shots.some(working)
				? { dot: 'animate-pulse bg-accent', text: made ? `${made} ready, making the rest` : 'making them' }
				: ready
					? { dot: 'bg-done', text: 'all ready' }
					: { dot: 'border border-muted', text: made ? `${made} ready` : 'none ready yet' }
	);
	// A shot that fails opens the shots, with the reason and the button to try again. Closing them again sticks.
	const failedIds = $derived(failed.map((shot) => shot.id).join());
	$effect(() => {
		if (failedIds) open = true;
	});

	const picked = $derived(models.find((model) => model.value === clipModel));
	const sizeItems = Object.keys(videoSizes).map((value) => ({ value, label: value }));
	// Models that follow the voiceover come first.
	const following = $derived(models.filter((model) => model.hears));
	const silent = $derived(models.filter((model) => !model.hears));
	// A model that wants a big balance held says so in the list, so it is not picked by mistake.
	const modelLabel = (model) => `${model.label} · ${perSecond(model.perSecond)}${model.note ? ' · needs a big balance' : ''}`;

	// The prompt every AI video is made with: shown as typed until it is saved, which happens when the box is left.
	let promptDraft = $state(null);
	const promptText = $derived(promptDraft ?? clipPrompt);
	const placeholders = ['person', 'product', 'action', 'line', 'seconds', 'voice'].map((name) => `{${name}}`).join(' ');

	async function savePrompt(text) {
		await onclipprompt(text);
		promptDraft = null;
	}

	const promptOf = (shot) => prompts[shot.id] ?? shot.prompt;
	const fieldNames = { motion: 'Motion' };

	function paymentNote(shot) {
		const { payment } = shot;
		if (!payment) return '';
		if (payment.state === 'waiting') return 'Paid, not collected yet.';
		if (payment.state === 'paid') return 'Already paid. No new cost.';
		if (payment.price) return `About ${money(payment.price.usd)} for ${payment.price.seconds} s.`;
		return picked ? 'Too long for this model.' : 'Price unavailable right now.';
	}

	// The button names the price when pressing it leads to a payment.
	const actionLabel = (shot) =>
		!working(shot) && shot.payment?.state === 'due' && shot.payment.price
			? `${states[shot.status].action} · ${money(shot.payment.price.usd)}`
			: states[shot.status].action;

	// A product shot needs a product photo.
	const blocked = (shot) => shot.type === 'product' && !photos.length;
</script>

{#snippet thumbnails(shot, number, field, items, selected)}
	{#if items.length > 1}
		<div class="flex flex-wrap gap-2" role="radiogroup" aria-label="{field === 'photo' ? 'Photo' : 'Face'} for shot {number}">
			{#each items as item, index (item.id)}
				<label
					class={[
						'size-8 cursor-pointer overflow-hidden rounded-lg border has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
						selected === item.id ? 'border-accent' : 'border-line'
					]}
				>
					<input
						class="sr-only"
						type="radio"
						name="shot-{field}-{shot.id}"
						checked={selected === item.id}
						aria-label="{field === 'photo' ? 'Photo' : 'Face'} {index + 1}"
						onchange={() => onchoose(shot.id, field, item.id)}
					/>
					<img class="size-full object-cover" src="/files/{item.file}" alt="" />
				</label>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet dropdown(shot, number, field, items, selected)}
	<span class="relative block">
		<select
			class="input h-8 px-2 pr-8 text-xs"
			aria-label="{fieldNames[field]} for shot {number}"
			value={selected}
			onchange={(event) => onchoose(shot.id, field, event.currentTarget.value)}
		>
			{#each items as item (item.value)}
				<option value={item.value}>{item.label}</option>
			{/each}
		</select>
		<ChevronDown class="pointer-events-none absolute top-2 right-2" />
	</span>
{/snippet}

{#if !shots.length}
	<Empty title="No shots yet" text="Each line of your script becomes a shot." icon={Film}>
		<button class="btn" type="button" onclick={onwrite}>Write the script</button>
	</Empty>
{:else}
	<section class="panel">
		<StepHeader number={3} title="Shots" text="One per line. Product shots are free; AI videos are paid." done={ready}>
			<span class="hint">All:</span>
			{#each shotTypes as type (type.value)}
				<button
					class="btn btn-small px-4"
					type="button"
					disabled={busy || (type.value === 'talking' && !faces.length)}
					onclick={() => onchoose('all', 'type', type.value)}
				>
					{type.label}
				</button>
			{/each}
		</StepHeader>

		<div class="mt-6">
			<p class="label">Video quality</p>
			<Choices label="Video quality" name="quality" variant="segment" items={sizeItems} value={clipResolution} onpick={onresolution} />
			<p class="hint mt-2">
				{#if aiVideo && picked && picked.resolution !== clipResolution}
					{picked.label} doesn't make {clipResolution}, so its clips are made at {picked.resolution}. The finished ad is still {clipResolution}.
				{:else}
					The size of the finished ad and of new AI videos. Higher is sharper and costs more; clips you already paid for in a higher size are reused free.
				{/if}
			</p>
		</div>

		<div class="mt-6">{@render productPhoto?.()}</div>

		{#if aiVideo}
			<div class="mt-6 flex flex-col gap-6 rounded-lg border border-line bg-canvas p-4">
				<div>
					<label class="block">
						<span class="label">AI video model</span>
						<span class="relative block">
							<select
								class="input"
								aria-label="AI video model"
								value={clipModel}
								disabled={busy || !models.length}
								onchange={(event) => onmodel(event.currentTarget.value)}
							>
								{#if !picked}<option value={clipModel}>{clipModel}</option>{/if}
								{#if following.length}
									<optgroup label="Lips follow your voiceover">
										{#each following as model (model.value)}
											<option value={model.value}>{modelLabel(model)}</option>
										{/each}
									</optgroup>
								{/if}
								{#if silent.length}
									<optgroup label="Starts from the person's photo, lips do not follow the voiceover">
										{#each silent as model (model.value)}
											<option value={model.value}>{modelLabel(model)}</option>
										{/each}
									</optgroup>
								{/if}
							</select>
							<ChevronDown class="pointer-events-none absolute top-3 right-4" />
						</span>
					</label>
					{#if !models.length}
						<p class="hint mt-2">Could not load the video models from OpenRouter. Try again shortly.</p>
					{:else if picked}
						<p class="hint mt-2">
							Costs {perSecond(picked.perSecond)}.
							{picked.hears
								? 'The lips follow your voiceover. You see the total before anything is paid.'
								: 'It cannot hear your voiceover, so the lips will not match the words. Pick one from the first group for talking shots.'}
						</p>
						{#if picked.note}<p class="hint mt-2">{picked.note}</p>{/if}
					{/if}
				</div>
				<div>
					<label class="block">
						<span class="label">Prompt</span>
						<textarea
							class="input min-h-64 px-3 text-xs leading-5"
							aria-label="Prompt for every AI video"
							maxlength="8000"
							value={promptText}
							oninput={(event) => (promptDraft = event.currentTarget.value)}
							onchange={(event) => savePrompt(event.currentTarget.value)}
						></textarea>
					</label>
					<div class="mt-2 flex items-start justify-between gap-4 max-md:flex-col">
						<p class="hint">
							Used for every AI video. Filled in for each shot: {placeholders}. What you write in a shot's own box (under Show shots) goes where {'{action}'} is.
						</p>
						{#if promptText.trim() !== defaultClipPrompt}
							<button class="btn btn-small shrink-0" type="button" onclick={() => savePrompt(defaultClipPrompt)}>Use the default prompt</button>
						{/if}
					</div>
				</div>
				<ExtraFiles {adId} {files} adding={adding.busy} error={adding.error} locked={busy} />
			</div>
		{/if}

		<div class="mt-6 flex flex-wrap items-center justify-between gap-4">
			<div class="min-w-0">
				<p class="flex items-center gap-2 text-xs font-medium">
					<span class={['size-2 shrink-0 rounded-full', overall.dot]}></span>
					{shots.length} {shots.length === 1 ? 'shot' : 'shots'} · {kinds} · {overall.text}
				</p>
				{#if failed.length && !open}
					<p class="mt-1 text-xs break-words text-danger">Shot {shots.indexOf(failed[0]) + 1}: {failed[0].error}</p>
				{/if}
			</div>
			<button class="btn btn-small" type="button" aria-expanded={open} aria-controls="shot-list" onclick={() => (open = !open)}>
				{open ? 'Hide shots' : 'Show shots'}
				<ChevronDown class={open ? 'rotate-180' : ''} />
			</button>
		</div>

		<div id="shot-list" class={['mt-6', !open && 'hidden']}>
			<!-- Columns never get so narrow that a price is cut off. -->
			<ul class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4 max-md:grid-cols-1">
				{#each shots as shot, index (shot.id)}
					<li class="flex min-w-0 flex-col gap-2">
						<div class="frame max-md:mx-auto max-md:max-w-56">
							{#if shot.image}
								<img class="size-full object-cover" src="/files/{shot.image}" alt="Shot {index + 1}" />
							{/if}
							{#if working(shot)}<div class="skeleton absolute inset-0 opacity-60"></div>{/if}
							<span class="badge absolute top-2 left-2">{index + 1}{shot.seconds ? ` · ${shot.seconds.toFixed(1)} s` : ''}</span>
							<button
								class="btn btn-small btn-icon absolute top-2 right-2 border-line-strong bg-canvas/90"
								type="button"
								aria-label="Remove shot {index + 1}"
								title="Remove shot"
								disabled={busy}
								onclick={() => onremove({ id: shot.id, number: index + 1, text: shot.text })}
							>
								<Trash2 />
							</button>
							<div class="absolute inset-x-2 bottom-2 flex flex-col gap-2">
								<p class="line-clamp-3 rounded-lg bg-canvas/80 px-2 py-1 text-center text-xs font-semibold" title={shot.said}>{shot.said}</p>
								{#if shot.status === 'running'}
									<div class="h-1 overflow-hidden rounded-full bg-canvas">
										<div class="h-full bg-accent" style:width="{shot.progress * 100}%"></div>
									</div>
								{/if}
							</div>
						</div>

						<p class="flex items-center gap-2 text-xs font-medium">
							<span class={['size-2 shrink-0 rounded-full', states[shot.status].dot]}></span>
							{states[shot.status].label}
						</p>

						<Choices
							label="Type of shot {index + 1}"
							name="shot-type-{shot.id}"
							variant="tabs"
							items={shotTypes}
							value={shot.type}
							onpick={(type) => onchoose(shot.id, 'type', type)}
						/>

						{#if shot.type === 'talking'}
							{@render thumbnails(shot, index + 1, 'face', faces, shot.faceId)}
							<label class="block">
								<span class="label">Shot prompt (optional)</span>
								<textarea
									class="input min-h-20 px-2 text-xs leading-5"
									name="prompt:{shot.id}"
									maxlength="8000"
									aria-label="What happens in shot {index + 1}"
									placeholder="What happens in this shot. Left empty: {defaultAction}"
									value={promptOf(shot)}
									oninput={(event) => {
										prompts[shot.id] = event.currentTarget.value;
										onprompt();
									}}
									onchange={onpromptdone}
								></textarea>
							</label>
							{#if paymentNote(shot)}<p class="hint tabular-nums">{paymentNote(shot)}</p>{/if}
						{:else}
							{@render thumbnails(shot, index + 1, 'photo', photos, shot.photoId)}
							{@render dropdown(shot, index + 1, 'motion', motions, shot.motion)}
						{/if}

						<button
							class="btn btn-small mt-auto"
							formaction="?/redo"
							name="shot"
							value={shot.id}
							disabled={disabled || working(shot) || blocked(shot)}
						>
							<RotateCcw />
							{actionLabel(shot)}
						</button>
						{#if shot.error}<p class="text-xs break-words text-danger">{shot.error}</p>{/if}
					</li>
				{/each}
			</ul>
		</div>
	</section>
{/if}
