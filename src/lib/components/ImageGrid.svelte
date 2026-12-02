<script>
	import ImagePlus from '@lucide/svelte/icons/image-plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { enhance } from '$app/forms';
	import ConfirmButton from './ConfirmButton.svelte';
	import FormError from './FormError.svelte';
	import { useForm } from '#lib/form.svelte.js';

	let { images, config } = $props();

	const upload = useForm({ reset: true });
	const remove = useForm();
	const error = $derived(upload.state.error || remove.state.error);
	const max = $derived(config.max ?? Infinity);

	// How many images the grid will hold once the running upload finishes.
	let expected = $state(0);
	const placeholders = $derived(upload.state.busy ? Math.max(0, Math.min(expected, max) - images.length) : 0);

	function onchange(event) {
		expected = images.length + event.currentTarget.files.length;
		event.currentTarget.form.requestSubmit();
	}
</script>

<div class="mt-6 grid grid-cols-4 gap-4 max-md:grid-cols-2">
	{#each images as image, index (image.id)}
		<figure class="relative overflow-hidden rounded-lg border border-line bg-canvas">
			<img class={['aspect-square w-full', config.fit]} src="/files/{image.file}" alt="{config.title} {index + 1}" />
			<form class="absolute top-2 right-2" method="post" action="?/removeImage" use:enhance={remove.submit}>
				<input type="hidden" name="image" value={image.id} />
				<ConfirmButton label="Remove image" confirm="Confirm" icon={Trash2} iconOnly class="btn-small bg-canvas" />
			</form>
		</figure>
	{/each}

	{#each { length: placeholders }}
		<div class="skeleton aspect-square" role="status" aria-label="Uploading"></div>
	{/each}

	{#if images.length < max}
		<!-- Hidden rather than removed while uploading, so the form stays alive -->
		<form class={[upload.state.busy && 'hidden']} method="post" action="?/upload" enctype="multipart/form-data" use:enhance={upload.submit}>
			<label
				class="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line-strong text-center transition-colors duration-150 focus-within:border-accent hover:bg-raised"
			>
				<ImagePlus />
				<span class="font-medium">Add images</span>
				<span class="hint">JPG, PNG or WebP</span>
				<input class="sr-only" type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple {onchange} />
			</label>
		</form>
	{/if}
</div>

{#if error}<FormError message={error} class="mt-4" />{/if}
