<script>
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Mic from '@lucide/svelte/icons/mic';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { refreshAll } from '$app/navigation';
	import FormError from './FormError.svelte';
	import SpeechProgress from './SpeechProgress.svelte';
	import Takes from './Takes.svelte';
	import VoiceConfirm from './VoiceConfirm.svelte';
	import Voiceover from './Voiceover.svelte';
	import { money } from '#lib/money.js';

	// Everything about the voice, folded away: making a video does it all without opening this.
	let {
		view,
		speaker,
		speaking,
		generator,
		hasLines,
		length,
		step,
		failure,
		notice,
		generating,
		voiceQuote,
		rewriteQuote,
		spokenOn = $bindable(),
		spoken = $bindable(),
		onspokeninput,
		onchange,
		oncancelvoice,
		oncancelrewrite
	} = $props();

	const voiceSteps = ['rewrite', 'voice', 'takes', 'pick'];
	let open = $state(false);
	const voiceover = $derived(view?.voiceover);
	const current = $derived(Boolean(view?.current));
	const takeLines = $derived(view?.lines ?? []);
	const warnings = $derived(view?.warnings ?? []);
	const busy = $derived(Boolean(step) || speaking || generating);
	// The spoken version still to be written is no problem: making the video writes it.
	const unwritten = $derived(spokenOn && /not been written|script changed/.test(view?.problem ?? ''));

	// Opens by itself whenever something here needs a look.
	$effect(() => {
		if (voiceQuote || rewriteQuote || notice || warnings.length || voiceSteps.includes(failure?.step) || voiceSteps.includes(step)) {
			open = true;
		}
	});

	const summary = $derived(
		!speaker
			? 'Pick a person above. Their voice reads the script.'
			: current
				? 'Voiceover ready'
				: unwritten
					? 'Writes the spoken version and makes takes with the video'
					: view?.problem && hasLines
						? view.problem
						: 'Made with the video'
	);
</script>

<section class="panel">
	<div class="flex flex-wrap items-center justify-between gap-4">
		<div class="flex min-w-0 items-center gap-4">
			<span class="tile"><Mic /></span>
			<div class="min-w-0">
				<h2 class="subheading">Voiceover</h2>
				<p class="hint mt-1">
					{#if speaker}{speaker.voiceLabel} · {speaker.speed.toFixed(2)}x ·{/if}
					<span class={current ? 'text-done' : ''}>{summary}</span>
				</p>
			</div>
		</div>
		<button class="btn" type="button" aria-expanded={open} onclick={() => (open = !open)}>
			{open ? 'Hide' : 'Check or change'}
			<ChevronDown class={open ? 'rotate-180' : ''} />
		</button>
	</div>

	<!-- Hidden rather than removed, so the spoken version is still saved with the form. -->
	<div class={['mt-6 border-t border-line pt-6', !open && 'hidden']}>
		<div class="flex flex-wrap items-start justify-between gap-4">
			<div>
				<label class="flex cursor-pointer items-center gap-2">
					<input class="size-4 accent-accent" type="checkbox" name="spokenOn" bind:checked={spokenOn} {onchange} />
					Make it spoken
				</label>
				<p class="hint mt-2">The script is rewritten the way people talk. Check it and change anything you like.</p>
			</div>
			{#if current}
				<span class="flex items-center gap-2 text-xs font-medium text-done">
					<span class="size-2 shrink-0 rounded-full bg-done"></span>
					Voiceover up to date
				</span>
			{:else}
				<button class="btn max-md:w-full" formaction="?/voice" disabled={!speaker || !hasLines || busy}>
					<Mic />
					{step === 'voice' ? 'Making voiceover' : 'Make voiceover only'}
				</button>
			{/if}
		</div>

		<div class={['mt-6', !spokenOn && 'hidden']}>
			<div class="flex flex-wrap items-center justify-between gap-4">
				<p class="hint">{generator.model} · {generator.paid ? 'paid, you confirm the cost first' : 'free, runs on this laptop'}</p>
				{#if !rewriteQuote}
					<button class="btn max-md:w-full" formaction="?/rewrite" disabled={!hasLines || !generator.ready || busy}>
						<Sparkles />
						{step === 'rewrite' ? 'Writing' : spoken ? 'Write it again' : 'Write spoken version'}
					</button>
				{/if}
			</div>
			{#if rewriteQuote}
				<div class="mt-4 rounded-lg border border-line-strong bg-raised p-4">
					<p class="font-medium">Write the spoken version for up to {money(rewriteQuote.usd)}?</p>
					<p class="hint mt-2">{rewriteQuote.model} on OpenRouter. Spent this month: {money(rewriteQuote.spent)} of {money(rewriteQuote.limit)}.</p>
					<input type="hidden" name="rewriteCost" value={rewriteQuote.usd} />
					<input type="hidden" name="rewriteModel" value={rewriteQuote.model} />
					<div class="mt-4 flex flex-wrap gap-2">
						<button class="btn btn-primary" formaction="?/rewrite" disabled={Boolean(step)}>
							{step === 'rewrite' ? 'Writing' : 'Confirm and write'}
						</button>
						<button class="btn" type="button" disabled={Boolean(step)} onclick={oncancelrewrite}>Cancel</button>
					</div>
				</div>
			{/if}
			{#if failure?.step === 'rewrite'}<FormError message={failure.message} class="mt-4" />{/if}
			<label class="mt-4 block">
				<span class="label">Spoken version</span>
				<textarea
					class="input min-h-40"
					name="spoken"
					maxlength="6000"
					placeholder="Written when you make the video. One line per shot."
					readonly={step === 'rewrite'}
					bind:value={spoken}
					oninput={onspokeninput}
					{onchange}
				></textarea>
			</label>
			{#each warnings as warning (warning)}
				<p class="mt-2 flex items-center gap-2 text-xs">
					<TriangleAlert class="text-ink" />
					{warning}
				</p>
			{/each}
		</div>

		{#if step === 'voice' || step === 'takes' || step === 'pick'}
			<div class="mt-6"><SpeechProgress /></div>
		{:else if speaking && !generating}
			<div class="mt-6"><SpeechProgress onidle={refreshAll} /></div>
		{/if}
		{#if voiceQuote}
			<div class="mt-6">
				<VoiceConfirm
					quote={voiceQuote}
					busy={Boolean(step)}
					formaction={voiceQuote.line === undefined ? '?/voice' : '?/takes'}
					send={(approval) => ({ ...approval, line: voiceQuote?.line })}
					oncancel={oncancelvoice}
				/>
			</div>
		{/if}
		{#if ['voice', 'takes', 'pick'].includes(failure?.step)}<FormError message={failure.message} class="mt-4" />{/if}
		{#if notice}<p class="hint mt-4">{notice}</p>{/if}

		{#if takeLines.some((line) => line.takes.length)}
			<div class="mt-8">
				<p class="label">Takes</p>
				<Takes lines={takeLines} disabled={busy} />
			</div>
		{/if}

		{#if voiceover}
			<div class="mt-8">
				<p class="label">Voiceover</p>
				{#key voiceover.id}
					<Voiceover {voiceover} {length} stale={!current} />
				{/key}
			</div>
		{/if}
	</div>
</section>
