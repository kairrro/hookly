<script>
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Dialog from './Dialog.svelte';
	import { money } from '#lib/money.js';

	// What the video will cost, answered before anything is paid.
	let { quote, onclose } = $props();

	const range = ({ likely, usd }) => (usd - likely > 0.00005 ? `${money(likely)} to ${money(usd)}` : `up to ${money(usd)}`);
	const has = (kind) => quote?.items.some((item) => item.kind === kind);
	// Sent back to the server, which pays only for this exact work at this price or less
	const approval = $derived(quote ? JSON.stringify({ only: quote.only, key: quote.key, usd: quote.usd }) : '');
</script>

<Dialog open={quote} label="Confirm the cost" {onclose}>
	<h2 class="heading">{quote.only ? 'Make this shot?' : 'Make this video?'}</h2>
	<ul class="mt-6 divide-y divide-line rounded-lg border border-line bg-canvas">
		{#each quote.items as item, index (index)}
			<li class="flex justify-between gap-4 px-4 py-2">
				<span>
					{item.label}
					{#if item.detail}<span class="hint mt-1 block">{item.detail}</span>{/if}
				</span>
				<span class="shrink-0 text-right tabular-nums">{range(item)}</span>
			</li>
		{/each}
	</ul>
	<p class="mt-4 flex items-baseline justify-between gap-4">
		<span class="subheading">Total</span>
		<span class="subheading tabular-nums">{range(quote)}</span>
	</p>
	<p class="hint mt-2">
		Paid with your OpenRouter credits, never more than {money(quote.usd)}. Spent this month: {money(quote.spent)} of {money(quote.limit)}.
	</p>
	{#if has('voice')}<p class="hint mt-2">The first take of each line is used. You can pick others afterwards under Voice.</p>{/if}
	{#if quote.link}
		<p class="hint mt-2">While an AI video is made, the voiceover audio and any video you added are on a temporary Cloudflare web link.</p>
	{/if}
	<div class="mt-6 flex flex-wrap justify-end gap-2">
		<button class="btn" type="button" onclick={onclose}>Cancel</button>
		<button class="btn btn-primary" formaction="?/render" name="approval" value={approval}>
			<Clapperboard />
			Confirm and make
		</button>
	</div>
</Dialog>
