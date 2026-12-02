<script>
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import FormError from './FormError.svelte';

	// The pictures and videos added to an ad, for its AI videos. Choosing files submits the form called
	// "add-files", which sits outside the editor's own form; removing one is a button of the editor's form.
	let { adId, files, adding, error, locked } = $props();
	const stopped = $derived(adding || locked);
</script>

<div>
	<p class="label">Your files</p>
	{#if files.length}
		<ul class="flex flex-wrap gap-4">
			{#each files as file (file.id)}
				<li class="flex w-20 flex-col gap-2">
					<div class="relative aspect-square overflow-hidden rounded-lg border border-line bg-canvas">
						{#if file.kind === 'video'}
							<video class="size-full object-cover" src="/files/{file.file}#t=0.1" muted preload="metadata" aria-label={file.name}></video>
						{:else}
							<img class="size-full object-cover" src="/files/{file.file}" alt={file.name} />
						{/if}
						<button
							class="btn btn-small btn-icon absolute top-1 right-1 size-6 border-line-strong bg-canvas/90"
							formaction="?/removeFile"
							name="file"
							value={file.id}
							aria-label="Remove {file.name}"
							title="Remove"
							disabled={stopped}
						>
							<Trash2 />
						</button>
					</div>
					<p class={['hint truncate text-center tabular-nums', file.label && 'text-ink']} title={file.name}>{file.label ?? 'Not sent'}</p>
				</li>
			{/each}
		</ul>
	{/if}

	<div class={['flex flex-col items-start gap-2', files.length && 'mt-4']}>
		<input type="hidden" name="ad" value={adId} form="add-files" />
		<label class={['btn has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent', stopped && 'pointer-events-none opacity-50']}>
			<Plus />
			{adding ? 'Adding' : 'Add pictures or videos'}
			<input
				class="sr-only"
				type="file"
				name="file"
				form="add-files"
				accept="image/jpeg,image/png,image/webp,video/mp4"
				multiple
				disabled={stopped}
				onchange={(event) => event.currentTarget.form.requestSubmit()}
			/>
		</label>
		<p class="hint">
			Sent with every AI video of this ad, to the models that take them. In the prompt, point to a file by its label, such as Image 5. JPG, PNG, WebP or MP4.
		</p>
	</div>
	{#if error}<FormError message={error} class="mt-4" />{/if}
</div>
