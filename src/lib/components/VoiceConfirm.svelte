<script>
	import { money } from '#lib/money.js';

	// quote: what the server priced. Confirming sends back its key and price, shaped by `send`,
	// as a form button, or to `onconfirm`.
	let { quote, busy, oncancel, formaction, name = 'voiceApproval', send = (approval) => approval, onconfirm } = $props();

	const approval = $derived({ key: quote.key, usd: quote.usd });
</script>

<div class="rounded-lg border border-line-strong bg-raised p-4" {@attach (node) => node.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
	<p class="font-medium">
		Make {quote.takes === 1 ? '1 voice take' : `${quote.takes} voice takes`} for up to {money(quote.usd)}?
	</p>
	<p class="hint mt-2">{quote.model} on OpenRouter. Spent this month: {money(quote.spent)} of {money(quote.limit)}.</p>
	<p class="hint mt-2">The real charge is usually lower.</p>
	<div class="mt-4 flex flex-wrap gap-2">
		<button
			class="btn btn-primary"
			type={onconfirm ? 'button' : 'submit'}
			{formaction}
			{name}
			value={JSON.stringify(send(approval))}
			disabled={busy}
			onclick={() => onconfirm?.(approval)}
		>
			{busy ? 'Speaking' : 'Confirm and make'}
		</button>
		<button class="btn" type="button" disabled={busy} onclick={oncancel}>Cancel</button>
	</div>
</div>
