<script>
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import { tick } from 'svelte';
	import { deserialize } from '$app/forms';
	import FormError from './FormError.svelte';
	import SpeechProgress from './SpeechProgress.svelte';
	import VoiceConfirm from './VoiceConfirm.svelte';

	let busy = $state(false);
	let sample = $state(null);
	let quote = $state(null);
	let error = $state('');
	let player = $state();
	let form;

	// Tests the voice shown in the form, saved or not. A paid voice shows its price first.
	async function test(approval) {
		const body = new FormData(form);
		if (approval) body.set('voiceApproval', JSON.stringify(approval));
		busy = true;
		error = '';
		try {
			const response = await fetch('?/testVoice', { method: 'POST', body, headers: { accept: 'application/json' } });
			const result = deserialize(await response.text());
			quote = result.data?.confirm ?? null;
			if (result.type !== 'success') {
				error = result.data?.error ?? 'The voice test failed.';
			} else if (!quote) {
				sample = result.data;
				await tick();
				await player?.play().catch(() => {});
			}
		} catch {
			error = 'The voice test failed.';
		} finally {
			busy = false;
		}
	}
</script>

<button
	class="btn"
	type="button"
	disabled={busy}
	onclick={(event) => {
		form = event.currentTarget.form;
		test();
	}}
>
	<Volume2 />
	{busy ? 'Speaking' : 'Test voice'}
</button>

{#if error}<FormError message={error} />{/if}
{#if quote}
	<div class="w-full"><VoiceConfirm {quote} {busy} onconfirm={test} oncancel={() => (quote = null)} /></div>
{/if}
{#if busy}<SpeechProgress />{/if}
{#if sample}
	<div class="w-full">
		<audio class="w-full" controls src="/files/{sample.file}" bind:this={player}></audio>
		<p class="hint mt-2">{sample.label}{sample.note ? ` · ${sample.note}` : ''}</p>
	</div>
{/if}
