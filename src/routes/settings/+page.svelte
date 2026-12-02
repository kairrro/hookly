<script>
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Music from '@lucide/svelte/icons/music';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { enhance } from '$app/forms';
	import Dialog from '#lib/components/Dialog.svelte';
	import Field from '#lib/components/Field.svelte';
	import FontList from '#lib/components/FontList.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import SaveRow from '#lib/components/SaveRow.svelte';
	import { defaultClipPrompt, sectionIcons } from '#lib/config.js';
	import { useForm } from '#lib/form.svelte.js';
	import { money } from '#lib/money.js';

	let { data } = $props();

	const save = useForm({ onSuccess: (form) => (form.elements.namedItem('openrouterKey').value = '') });
	const removeKey = useForm({ onSuccess: () => (askKey = false) });
	const addFont = useForm({ reset: true });
	const removeFont = useForm({ onSuccess: () => (removing = null) });
	// Things asked about before they are removed
	let askKey = $state(false);
	let removing = $state(null);

	const limit = $derived(Number(data.values.monthlyLimit));
	const used = $derived(limit > 0 ? Math.min(100, (data.spent / limit) * 100) : 100);

	// Puts the original prompt back in the box. It counts once the settings are saved.
	function useDefaultPrompt(event) {
		const box = event.currentTarget.form.elements.namedItem('clipPrompt');
		box.value = defaultClipPrompt;
		box.dispatchEvent(new Event('input', { bubbles: true }));
	}
</script>

<PageHeader title="Settings" text="Keys and spending, the voice, music and fonts." icon={SettingsIcon} />

<form class="mt-8" method="post" action="?/save" use:enhance={save.submit} oninput={save.edited}>
	{#each data.sections as section (section.id)}
		{@const Icon = sectionIcons[section.id]}
		<section class="panel mb-6 scroll-mt-6" id={section.id}>
			<h2 class="subheading flex items-center gap-4">
				<span class="tile"><Icon /></span>
				{section.title}
			</h2>
			{#if section.id === 'fonts'}
				<FontList fonts={data.fonts} busy={addFont.state.busy} error={addFont.state.error} onremove={(font) => (removing = font)} />
			{:else}
				<div class="mt-6 grid grid-cols-3 gap-6 max-md:grid-cols-1">
					{#each section.fields as field (field.name)}
						<div class={[field.wide || field.type === 'password' ? 'col-span-full' : '']}>
							<Field {field} value={data.values[field.name]} />
						</div>
					{/each}
				</div>
			{/if}

			{#if section.id === 'paid'}
				<div class="mt-4 flex min-h-8 items-center justify-between gap-4">
					<p class="hint flex items-center gap-2">
						<KeyRound />
						{data.keyEnding ? `A key is saved, ending in ${data.keyEnding}.` : 'No key saved. Needed for OpenRouter scripts, voices and AI clips.'}
					</p>
					{#if data.keyEnding}
						<button class="btn btn-small" type="button" onclick={() => (askKey = true)}>
							<Trash2 />
							Remove key
						</button>
					{/if}
				</div>
				<div class="mt-6 border-t border-line pt-6">
					<div class="flex items-baseline justify-between gap-4">
						<span class="label mb-0">Spent this month</span>
						<span class="font-medium tabular-nums">{money(data.spent)} of {money(limit)}</span>
					</div>
					<div class="mt-4 h-1 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Monthly spend" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(used)}>
						<div class={['h-full', data.spent >= limit ? 'bg-danger' : 'bg-ink']} style:width="{used}%"></div>
					</div>
				</div>
			{:else if section.id === 'clips'}
				<div class="mt-4 flex items-center justify-between gap-4">
					<p class="hint">Each shot's own description goes where {'{action}'} is. A change applies to the clips you make next, never to ones you already have.</p>
					<button class="btn btn-small shrink-0" type="button" onclick={useDefaultPrompt}>Use the default prompt</button>
				</div>
			{:else if section.id === 'music'}
				<p class={['mt-4 flex items-center gap-2 text-xs', data.tracks === null ? 'text-danger' : 'text-muted']}>
					<Music class={data.tracks === null ? 'text-danger' : ''} />
					{#if data.tracks === null}
						The saved folder no longer exists.
					{:else}
						{data.tracks} audio {data.tracks === 1 ? 'file' : 'files'} in the saved folder.
					{/if}
				</p>
			{/if}
		</section>
	{/each}

	<div class="dock">
		<SaveRow form={save} label="Save settings" />
	</div>
</form>

<form id="add-font" method="post" action="?/addFont" enctype="multipart/form-data" use:enhance={addFont.submit}></form>

<form method="post" action="?/removeKey" use:enhance={removeKey.submit}>
	<Dialog open={askKey} label="Remove the API key" onclose={() => (askKey = false)}>
		<h2 class="heading">Remove the API key?</h2>
		<p class="hint mt-4">
			The key ending in {data.keyEnding} is deleted from this app. Voices, scripts and AI clips stop working until you add a key again.
		</p>
		{#if removeKey.state.error}<FormError message={removeKey.state.error} class="mt-4" />{/if}
		<div class="mt-6 flex flex-wrap justify-end gap-2">
			<button class="btn" type="button" onclick={() => (askKey = false)}>Cancel</button>
			<button class="btn btn-danger" disabled={removeKey.state.busy}>
				<Trash2 />
				Confirm removal
			</button>
		</div>
	</Dialog>
</form>

<form method="post" action="?/removeFont" use:enhance={removeFont.submit}>
	<input type="hidden" name="file" value={removing?.file ?? ''} />
	<Dialog open={removing} label="Remove font" onclose={() => (removing = null)}>
		<h2 class="heading">Remove {removing?.name}?</h2>
		<p class="hint mt-4">The file {removing?.file} is deleted from this app. Text that uses it switches to Arial Black.</p>
		{#if removeFont.state.error}<FormError message={removeFont.state.error} class="mt-4" />{/if}
		<div class="mt-6 flex flex-wrap justify-end gap-2">
			<button class="btn" type="button" onclick={() => (removing = null)}>Cancel</button>
			<button class="btn btn-danger" disabled={removeFont.state.busy}>
				<Trash2 />
				Remove font
			</button>
		</div>
	</Dialog>
</form>
