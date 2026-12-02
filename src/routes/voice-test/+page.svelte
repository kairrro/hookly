<script>
	import AudioLines from '@lucide/svelte/icons/audio-lines';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Users from '@lucide/svelte/icons/users';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { refreshAll } from '$app/navigation';
	import Empty from '#lib/components/Empty.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import SpeechProgress from '#lib/components/SpeechProgress.svelte';
	import VoiceConfirm from '#lib/components/VoiceConfirm.svelte';

	let { data } = $props();

	let line = $state(untrack(() => data.line));
	let busy = $state(false);
	let quote = $state(null);
	let failure = $state('');

	const submit = () => {
		busy = true;
		failure = '';
		return async ({ result, update }) => {
			await update({ reset: false, refreshAll: true, navigate: false });
			busy = false;
			quote = result.data?.confirm ?? null;
			if (result.type === 'failure') failure = result.data?.error;
			else line = data.line;
		};
	};
</script>

<PageHeader title="Voice test" text="One line read by every person, so you can compare their voices." icon={AudioLines} />

{#if !data.rows.length}
	<div class="mt-8">
		<Empty title="Add a person first" text="Each person is read here in their own voice." icon={Users}>
			<a class="btn btn-primary" href="/people">Add person</a>
		</Empty>
	</div>
{:else}
	<form class="mt-8 flex flex-col gap-6" method="post" action="?/make" use:enhance={submit}>
		<section class="panel">
			<label class="block">
				<span class="label">Sample line</span>
				<textarea class="input" name="line" maxlength="500" bind:value={line} oninput={() => (quote = null)}></textarea>
			</label>
			<div class="mt-4 flex flex-wrap items-center gap-4">
				<button class="btn btn-primary max-md:w-full" name="which" value="all" disabled={busy || data.speaking}>
					<AudioLines />
					Make missing samples
				</button>
				{#if line !== data.line}
					<button class="btn max-md:w-full" formaction="?/line" disabled={busy}>Show this line's samples</button>
				{/if}
			</div>
			{#if busy}
				<div class="mt-6"><SpeechProgress /></div>
			{:else if data.speaking}
				<div class="mt-6"><SpeechProgress onidle={refreshAll} /></div>
			{/if}
			{#if quote}
				<div class="mt-6">
					<VoiceConfirm
						{quote}
						{busy}
						formaction="?/make"
						send={(approval) => ({ ...approval, which: quote?.which })}
						oncancel={() => (quote = null)}
					/>
				</div>
			{/if}
			{#if failure}<FormError message={failure} class="mt-4" />{/if}
		</section>

		<ul class="grid grid-cols-2 gap-4 max-md:grid-cols-1">
			{#each data.rows as row (row.id)}
				<li class="panel flex flex-col gap-4 p-6">
					<div class="flex items-center gap-4">
						<span class="size-12 shrink-0 overflow-hidden rounded-full border border-line bg-canvas">
							{#if row.image}<img class="size-full object-cover" src="/files/{row.image}" alt="" />{/if}
						</span>
						<span class="min-w-0">
							<span class="subheading block truncate">{row.name}</span>
							<span class="hint block truncate">{row.voice}</span>
						</span>
					</div>
					{#if row.sample}
						{#key row.sample.file}
							<audio class="w-full" controls preload="metadata" src="/files/{row.sample.file}"></audio>
						{/key}
						<button class="btn btn-small self-start" name="which" value="{row.id}:again" disabled={busy || data.speaking}>
							<RefreshCw />
							New one
						</button>
					{:else}
						<button class="btn self-start" name="which" value={row.id} disabled={busy || data.speaking}>Make</button>
					{/if}
				</li>
			{/each}
		</ul>
	</form>
{/if}
