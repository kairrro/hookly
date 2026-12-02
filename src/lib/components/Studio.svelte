<script>
	import Check from '@lucide/svelte/icons/check';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { onDestroy, tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { beforeNavigate, refreshAll } from '$app/navigation';
	import Choices from './Choices.svelte';
	import Dialog from './Dialog.svelte';
	import FormError from './FormError.svelte';
	import MakeBar from './MakeBar.svelte';
	import MakeDialog from './MakeDialog.svelte';
	import PageHeader from './PageHeader.svelte';
	import ScriptOptions from './ScriptOptions.svelte';
	import ShotGrid from './ShotGrid.svelte';
	import StepHeader from './StepHeader.svelte';
	import VideoPanel from './VideoPanel.svelte';
	import VoicePanel from './VoicePanel.svelte';
	import { kinds, lengths, wordsPerSecond } from '#lib/config.js';
	import { money } from '#lib/money.js';
	import { spokenLines } from '#lib/spoken.js';

	let { data } = $props();

	// The editor owns these after the first load, so a background save never overwrites typing.
	const saved = untrack(() => data.draft);
	// The one product every ad advertises: only its name and photos are shown
	const brand = saved.brand_id;
	let photoAdding = $state({ busy: false, error: '' });
	let photo = $state(saved.photo_id);
	let person = $state(saved.person_id);
	// A voice for this ad instead of the person's own
	let speechVoice = $state(saved.speech_voice ?? '');
	let length = $state(saved.length);
	let script = $state(saved.script);
	let music = $state(saved.music);
	let captionsOn = $state(Boolean(saved.captions_on));
	// How the captions look, the same for every ad
	let styles = $state(untrack(() => ({ ...data.style })));
	// Captions and shot descriptions typed here, so a background save never overwrites them
	let drafts = $state({});
	let prompts = $state({});
	let spokenOn = $state(Boolean(saved.spoken_on));
	let spoken = $state(saved.spoken);
	// Typed in since the last save. A rewrite replaces the box, so only typing saves it.
	let spokenEdited = $state(false);
	// Pictures and videos being added to the ad
	let adding = $state({ busy: false, error: '' });

	const minFaces = kinds.people.images.min;
	const lengthItems = lengths.map((value) => ({ value, label: `${value}s` }));

	const brandPhotos = $derived(data.photos.filter((item) => item.brand_id === brand));
	const photoItems = $derived(
		brandPhotos.map((item, index) => ({ value: item.id, image: item.file, alt: `Product photo ${index + 1}` }))
	);
	const personItems = $derived(
		data.people.map((item) => ({
			value: item.id,
			label: item.name,
			image: item.image,
			sub: item.faces < minFaces ? `Needs ${minFaces} face images` : item.voice,
			disabled: item.faces < minFaces
		}))
	);

	const options = $derived(data.options[brand] ?? []);
	const brandName = $derived(data.productName);
	const words = $derived(script.split(/\s+/).filter(Boolean).length);
	const speaker = $derived(data.people.find((item) => item.id === person));
	const seconds = $derived(Math.round(words / (wordsPerSecond * (speaker?.speed ?? 1))));
	const lines = $derived(spokenLines(script));
	const generating = $derived(Boolean(data.studio?.activity));
	// Product shots show the product photo. New shots start as product shots.
	const needsPhoto = $derived(!data.studio?.shots.length || data.studio.shots.some((shot) => shot.type === 'product'));
	const missing = $derived(
		!speaker
			? 'Pick a person. Their voice reads the script.'
			: !lines.length
				? 'Write a script.'
				: needsPhoto && !brandPhotos.length
					? 'Add a product photo.'
					: !data.hasKey && !data.voice?.current
						? 'Add your OpenRouter API key in Settings. The voice needs it.'
						: ''
	);

	let form = $state();
	let scriptInput = $state();
	let saveState = $state('');
	let timer;
	let saving = Promise.resolve();
	let open = true;
	onDestroy(() => (open = false));

	const post = (action, body, options) =>
		fetch(`/?/${action}`, { method: 'POST', body, headers: { accept: 'application/json' }, ...options }).then((response) =>
			response.json()
		);

	function save() {
		clearTimeout(timer);
		timer = undefined;
		// A change makes a shown price out of date.
		makeQuote = voiceQuote = rewriteQuote = null;
		const body = new FormData(form);
		const edited = spokenEdited;
		spokenEdited = false;
		saveState = 'saving';
		// One request at a time, so an older save can never land after a newer one.
		saving = saving
			.then(() => post('save', body, { keepalive: true }))
			.then(async (result) => {
				saveState = result.type === 'success' ? 'saved' : 'failed';
				if (result.type !== 'success') spokenEdited ||= edited;
				// Shots and the video status follow the saved script.
				if (open && !timer) await refreshAll();
			})
			.catch(() => {
				saveState = 'failed';
				spokenEdited ||= edited;
			});
	}

	// Waits for the DOM to show the new choice before reading the form.
	const saveNow = () => tick().then(save);

	function saveSoon() {
		clearTimeout(timer);
		timer = setTimeout(save, 600);
	}

	beforeNavigate(() => {
		if (timer) save();
	});

	// While jobs run, keep the progress, thumbnails and preview current.
	$effect(() => {
		if (!generating) return;
		const poll = setInterval(refreshAll, 800);
		return () => clearInterval(poll);
	});

	// "Make video" writes the spoken version in the background, so the box follows the saved one unless
	// it is being typed in.
	let savedSpoken = saved.spoken;
	$effect(() => {
		const latest = data.draft.spoken;
		untrack(() => {
			if (latest === savedSpoken) return;
			savedSpoken = latest;
			if (!spokenEdited) spoken = latest;
		});
	});

	let step = $state('');
	let quote = $state(null);
	let failure = $state(null);
	let notice = $state('');
	// Prices waiting to be confirmed: the whole video or a shot, voice takes, and the rewrite
	let makeQuote = $state(null);
	let voiceQuote = $state(null);
	let rewriteQuote = $state(null);
	// The shot the user is asked about removing
	let removing = $state(null);

	const submit = async ({ action }) => {
		clearTimeout(timer);
		timer = undefined;
		const running = action.search.slice(2);
		step = running;
		failure = null;
		notice = '';
		makeQuote = null;
		removing = null;
		// This request carries what was typed in the spoken version.
		spokenEdited = false;
		await saving;

		return async ({ result, update }) => {
			// If the user has moved to another page, don't pull them back; the result is saved.
			if (!open) return;
			// Without navigate: false the address would lose which ad is open.
			await update({ reset: false, refreshAll: true, navigate: false });
			step = '';
			quote = result.data?.quote ?? null;
			makeQuote = result.data?.confirm ?? null;
			voiceQuote = result.data?.voiceConfirm ?? null;
			rewriteQuote = result.data?.rewriteQuote ?? null;
			notice = result.data?.notice ?? '';
			if (typeof result.data?.spoken === 'string') spoken = result.data.spoken;
			const removed = result.data?.removed;
			if (removed) {
				script = removed.script;
				spoken = removed.spoken;
			}
			if (result.type === 'failure') failure = { step: running, message: result.data?.error };
		};
	};

	// Adding pictures and videos is its own form, since a file is sent apart from the editor's text.
	const addFiles = () => {
		adding = { busy: true, error: '' };
		makeQuote = null;
		return async ({ result, update }) => {
			if (!open) return;
			await update({ reset: true, refreshAll: true, navigate: false });
			adding = { busy: false, error: result.type === 'failure' ? (result.data?.error ?? 'Could not add the files.') : '' };
		};
	};

	// One choice for a shot, or with shot 'all' for every shot
	async function chooseShot(shot, field, value) {
		makeQuote = null;
		await saving;
		const body = new FormData();
		for (const [key, entry] of Object.entries({ ad: data.draft.id, shot, field, value })) body.set(key, entry);
		await post('shot', body);
		await refreshAll();
	}

	// The video model every AI video is made with
	async function chooseModel(model) {
		makeQuote = null;
		await saving;
		const body = new FormData();
		body.set('model', model);
		await post('model', body);
		await refreshAll();
	}

	// The size of AI videos and the finished ad
	async function chooseResolution(value) {
		makeQuote = null;
		await saving;
		const body = new FormData();
		body.set('resolution', value);
		await post('resolution', body);
		await refreshAll();
	}

	// The prompt every AI video is made with. A clip that is already made keeps the prompt it was made with.
	async function choosePrompt(text) {
		await saving;
		const body = new FormData();
		body.set('prompt', text);
		await post('prompt', body);
		await refreshAll();
	}

	// Adding product photos is its own form too. The newest photo is the one used.
	const addPhotos = () => {
		photoAdding = { busy: true, error: '' };
		makeQuote = null;
		return async ({ result, update }) => {
			if (!open) return;
			await update({ reset: true, refreshAll: true, navigate: false });
			photoAdding = { busy: false, error: result.type === 'failure' ? (result.data?.error ?? 'Could not add the photo.') : '' };
			if (result.type === 'success') {
				photo = photoItems.at(-1)?.value ?? null;
				saveNow();
			}
		};
	};

	async function removePhoto() {
		makeQuote = null;
		await saving;
		const body = new FormData();
		body.set('photo', photo);
		await post('removePhoto', body);
		await refreshAll();
		photo = photoItems[0]?.value ?? null;
		saveNow();
	}

	function pickLength() {
		quote = null;
		saveNow();
	}

	// The hook is the first line of the script.
	function useOption(option) {
		script = [option.hook, option.script].filter(Boolean).join('\n');
		saveNow();
	}

	function onkeydown(event) {
		// Enter in a field must not submit the form.
		if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault();
	}
</script>

<svelte:window onpagehide={() => timer && save()} />

<PageHeader title="Create" text="A person, a script and your pictures become a vertical video ad." icon={Clapperboard}>
	{#if saveState === 'saving'}
		<span class="hint">Saving</span>
	{:else if saveState === 'saved'}
		<span class="flex items-center gap-2 text-xs text-done" role="status"><Check class="text-done" />Saved</span>
	{:else if saveState === 'failed'}
		<FormError message="Not saved" />
	{/if}
	{#if data.studio?.video}
		<button class="btn" form="studio" formaction="?/newAd" disabled={Boolean(step)}><Plus />New ad</button>
	{/if}
</PageHeader>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form id="studio" class="mt-8 flex flex-col gap-6" method="post" action="?/save" bind:this={form} use:enhance={submit} {onkeydown}>
	<input type="hidden" name="ad" value={data.draft.id ?? ''} />
	<input type="hidden" name="voiceOptions" value="1" />
	<input type="hidden" name="spokenEdited" value={spokenEdited ? '1' : ''} />

	<section class="panel">
		<StepHeader
			number={1}
			title="Person"
			text="Who speaks in the ad, and in which voice."
			done={Boolean(speaker)}
		/>
		<div class="mt-6">
			{#if personItems.length}
				<Choices
					label="Person"
					name="person"
					items={personItems}
					bind:value={person}
					onpick={() => {
						speechVoice = '';
						saveNow();
					}}
				/>
			{/if}
			{#if speaker && data.voiceOptions.length > 1}
				<label class="mt-4 block max-w-sm">
					<span class="label">Voice</span>
					<select class="input" name="speechVoice" bind:value={speechVoice} onchange={saveNow}>
						{#each data.voiceOptions as option (option.value)}
							<option value={option.value}>{option.label}</option>
						{/each}
					</select>
				</label>
			{/if}
			{#if personItems.every((item) => item.disabled)}
				<p class={['hint', personItems.length && 'mt-2']}>
					No person is ready yet.
					<a class="text-ink underline underline-offset-4" href="/people">Add a person with {minFaces} face images</a>
				</p>
			{/if}
		</div>
	</section>

	<section class="panel">
		<StepHeader number={2} title="Script" text="Write it yourself, or let the script model offer three." done={Boolean(lines.length)}>
			<Choices label="Length" name="length" variant="segment" items={lengthItems} bind:value={length} onpick={pickLength} />
		</StepHeader>

		<div class="mt-6 flex flex-wrap items-center justify-between gap-4">
			<p class="hint">
				{data.generator.model} · {data.generator.paid ? 'paid, you confirm the cost first' : 'free, runs on this laptop'}
			</p>
			{#if !quote}
				<button
					class="btn max-md:w-full"
					formaction={data.generator.paid ? '?/quote' : '?/generate'}
					disabled={!data.generator.ready || !brand || Boolean(step)}
				>
					<PenLine />
					{#if step === 'quote'}Checking price{:else if step === 'generate'}Writing{:else}Generate 3 options{/if}
				</button>
			{/if}
		</div>

		{#if !data.generator.ready}
			<p class="hint mt-4">
				Add your OpenRouter API key in <a class="text-ink underline underline-offset-4" href="/settings">Settings</a> to generate scripts.
			</p>
		{/if}

		{#if quote}
			<div class="mt-4 rounded-lg border border-line-strong bg-raised p-4">
				<p class="font-medium">Write 3 options for up to {money(quote.usd)}?</p>
				<p class="hint mt-2">{quote.model} on OpenRouter. Spent this month: {money(quote.spent)} of {money(quote.limit)}.</p>
				<input type="hidden" name="confirmedCost" value={quote.usd} />
				<input type="hidden" name="confirmedModel" value={quote.model} />
				<div class="mt-4 flex flex-wrap gap-2">
					<button class="btn btn-primary" formaction="?/generate" disabled={Boolean(step)}>
						{step ? 'Writing' : 'Confirm and generate'}
					</button>
					<button class="btn" type="button" disabled={Boolean(step)} onclick={() => (quote = null)}>Cancel</button>
				</div>
			</div>
		{/if}

		{#if failure && (failure.step === 'quote' || failure.step === 'generate')}
			<FormError message={failure.message} class="mt-4" />
		{/if}

		{#if step === 'generate' || options.length}
			<div class="mt-6">
				<ScriptOptions {options} {script} loading={step === 'generate'} onuse={useOption} />
			</div>
		{/if}

		<div class="mt-6 border-t border-line pt-6">
			<label class="block">
				<span class="label">Script</span>
				<textarea
					class="input min-h-48"
					name="script"
					maxlength="4500"
					placeholder="One sentence per line. The first line is the hook that opens the ad."
					bind:this={scriptInput}
					bind:value={script}
					oninput={saveSoon}
					onchange={saveNow}
				></textarea>
				<span class="hint mt-2 block">
					The first line is the hook that opens the ad. {words}
					{words === 1 ? 'word' : 'words'}, about {seconds} s of speech{seconds > length ? `. Longer than ${length} s.` : ''}
				</span>
			</label>
		</div>
	</section>

	{#snippet productPhoto()}
		<div>
			<p class="label">Product photo</p>
			{#if photoItems.length}
				<Choices label="Product photo" name="photo" variant="photo" items={photoItems} bind:value={photo} onpick={saveNow} />
			{/if}
			<div class={['flex flex-wrap items-center gap-2', photoItems.length && 'mt-4']}>
				<label class={['btn has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent', photoAdding.busy && 'pointer-events-none opacity-50']}>
					<Plus />
					{photoAdding.busy ? 'Adding' : 'Add product photo'}
					<input
						class="sr-only"
						type="file"
						name="photos"
						form="add-photos"
						accept="image/jpeg,image/png,image/webp"
						multiple
						disabled={photoAdding.busy}
						onchange={(event) => event.currentTarget.form.requestSubmit()}
					/>
				</label>
				{#if photoItems.length}
					<button class="btn btn-small" type="button" onclick={removePhoto} disabled={Boolean(step)}>
						<Trash2 />
						Remove this photo
					</button>
				{/if}
			</div>
			<p class="hint mt-2">Shown in free product shots, and sent to AI videos as the product.</p>
			{#if photoAdding.error}<FormError message={photoAdding.error} class="mt-4" />{/if}
		</div>
	{/snippet}

	<ShotGrid
		{productPhoto}
		shots={data.studio?.shots ?? []}
		photos={brandPhotos}
		faces={data.studio?.faces ?? []}
		files={data.studio?.files ?? []}
		models={data.models}
		clipModel={data.clipModel}
		clipResolution={data.clipResolution}
		onresolution={chooseResolution}
		clipPrompt={data.clipPrompt}
		adId={data.draft.id}
		{adding}
		bind:prompts
		onprompt={saveSoon}
		onpromptdone={saveNow}
		disabled={!speaker || !lines.length || Boolean(step) || generating}
		busy={Boolean(step) || generating}
		onchoose={chooseShot}
		onmodel={chooseModel}
		onclipprompt={choosePrompt}
		onremove={(shot) => (removing = shot)}
		onwrite={() => scriptInput.focus()}
	/>

	<VoicePanel
		view={data.voice}
		{speaker}
		speaking={data.speaking}
		generator={data.generator}
		hasLines={Boolean(lines.length)}
		{length}
		{step}
		{failure}
		{notice}
		{generating}
		{voiceQuote}
		{rewriteQuote}
		bind:spokenOn
		bind:spoken
		onspokeninput={() => {
			spokenEdited = true;
			saveSoon();
		}}
		onchange={saveNow}
		oncancelvoice={() => (voiceQuote = null)}
		oncancelrewrite={() => (rewriteQuote = null)}
	/>

	<VideoPanel
		studio={data.studio}
		tracks={data.tracks}
		fonts={data.fonts}
		{brandName}
		fallback={brandPhotos.find((item) => item.id === photo)?.file}
		bind:styles
		bind:drafts
		bind:captionsOn
		bind:music
		onchange={saveNow}
		oninput={saveSoon}
	/>

	<MakeBar
		studio={data.studio}
		{missing}
		{step}
		{brandName}
		failure={['render', 'redo', 'remove'].includes(failure?.step) ? failure.message : ''}
	/>

	<MakeDialog quote={makeQuote} onclose={() => (makeQuote = null)} />

	<Dialog open={removing} label="Remove shot" onclose={() => (removing = null)}>
		<h2 class="heading">Remove shot {removing?.number}?</h2>
		<p class="mt-4 rounded-lg border border-line bg-canvas p-4">{removing?.text}</p>
		<p class="hint mt-4">
			Its line leaves the script too. Takes and clips you already paid for are kept, so putting the line back costs nothing.
		</p>
		<div class="mt-6 flex flex-wrap justify-end gap-2">
			<button class="btn" type="button" onclick={() => (removing = null)}>Keep it</button>
			<button class="btn btn-danger" formaction="?/remove" name="remove" value={removing?.id}>
				<Trash2 />
				Remove shot
			</button>
		</div>
	</Dialog>
</form>

<!-- The file picker of "Your files" belongs to this form, which has to sit outside the editor's form. -->
<form id="add-files" method="post" action="?/addFiles" enctype="multipart/form-data" use:enhance={addFiles} hidden></form>
<form id="add-photos" method="post" action="?/addPhotos" enctype="multipart/form-data" use:enhance={addPhotos} hidden></form>
