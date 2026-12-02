<script>
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { enhance } from '$app/forms';
	import ConfirmButton from './ConfirmButton.svelte';
	import Field from './Field.svelte';
	import ImageGrid from './ImageGrid.svelte';
	import SaveRow from './SaveRow.svelte';
	import { kinds } from '#lib/config.js';
	import { useForm } from '#lib/form.svelte.js';

	let { kind, record, images, fields, actions, imageActions, after } = $props();

	const config = $derived(kinds[kind]);
	const save = useForm();
	const remove = useForm();
</script>

<a class="hint inline-flex items-center gap-2 rounded-lg transition-colors duration-150 hover:text-ink" href="/{kind}">
	<ArrowLeft />
	{config.title}
</a>
<div class="mt-4 flex items-center gap-4">
	<span class="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line-strong bg-raised">
		{#if images.length}
			<img class={['size-full', config.images.fit]} src="/files/{images[0].file}" alt="" />
		{:else}
			<config.icon />
		{/if}
	</span>
	<h1 class="heading min-w-0 break-words">{record.name}</h1>
</div>

<section class="panel mt-8">
	<form method="post" action="?/save" use:enhance={save.submit} oninput={save.edited}>
		<div class="grid grid-cols-2 gap-6 max-md:grid-cols-1">
			{#each fields ?? config.fields as field (field.name)}
				<Field {field} value={record[field.name]} />
			{/each}
		</div>
		<div class="mt-8">
			<SaveRow form={save}>{@render actions?.()}</SaveRow>
		</div>
	</form>
</section>

<section class="panel mt-6">
	<h2 class="subheading">{config.images.title}</h2>
	<p class="hint mt-2">{config.images.hint}</p>
	{#if config.images.min && images.length < config.images.min}
		<p class="hint mt-2 flex items-center gap-2">
			<span class="size-2 shrink-0 rounded-full border border-muted"></span>
			{config.images.min - images.length} more needed before this {config.noun} can be used.
		</p>
	{/if}
	<ImageGrid {images} config={config.images} />
	{@render imageActions?.()}
</section>

{@render after?.()}

<form class="mt-8" method="post" action="?/delete" use:enhance={remove.submit}>
	<ConfirmButton label="Delete {config.noun}" icon={Trash2} />
</form>
