<script>
	import WandSparkles from '@lucide/svelte/icons/wand-sparkles';
	import { enhance } from '$app/forms';
	import FormError from './FormError.svelte';
	import Progress from './Progress.svelte';
	import { faceModel } from '#lib/config.js';
	import { money } from '#lib/money.js';

	let { count } = $props();

	let step = $state('');
	let quote = $state(null);
	let error = $state('');

	const submit = ({ action }) => {
		step = action.search.slice(2);
		error = '';
		return async ({ result, update }) => {
			await update({ reset: false });
			step = '';
			quote = result.data?.quote ?? null;
			if (result.type === 'failure') error = result.data?.error ?? 'Something went wrong';
		};
	};
</script>

<form class="mt-6 border-t border-line pt-6" method="post" use:enhance={submit}>
	{#if step === 'generateFace'}
		<Progress label="Drawing the face" />
	{:else if quote}
		<div class="rounded-lg border border-line-strong bg-raised p-4">
			<p class="font-medium">Generate 1 face image for up to {money(quote.usd)}?</p>
			<p class="hint mt-2">{quote.model} on OpenRouter. Spent this month: {money(quote.spent)} of {money(quote.limit)}.</p>
			<input type="hidden" name="confirmedCost" value={quote.usd} />
			<div class="mt-4 flex flex-wrap gap-2">
				<button class="btn btn-primary" formaction="?/generateFace">Confirm and generate</button>
				<button class="btn" type="button" onclick={() => (quote = null)}>Cancel</button>
			</div>
		</div>
	{:else}
		<div class="flex flex-wrap items-center gap-4">
			<button class="btn" formaction="?/quoteFace" disabled={Boolean(step)}>
				<WandSparkles />
				{step ? 'Checking price' : 'Generate a face'}
			</button>
			<p class="hint">
				{faceModel.label} draws it from the saved description{count ? ', matching the first image' : ''}. Paid: you confirm the cost
				first.
			</p>
		</div>
	{/if}
	{#if error}<FormError message={error} class="mt-4" />{/if}
</form>
