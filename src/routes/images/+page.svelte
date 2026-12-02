<script>
	import Download from '@lucide/svelte/icons/download';
	import ImageIcon from '@lucide/svelte/icons/image';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { onDestroy, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import Choices from '#lib/components/Choices.svelte';
	import ConfirmButton from '#lib/components/ConfirmButton.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { imageCost, imageShapes, mostReferences } from '#lib/config.js';
	import { money } from '#lib/money.js';

	let { data } = $props();

	let model = $state(untrack(() => (data.models.find((item) => item.preferred) ?? data.models[0])?.id ?? ''));
	let shape = $state(imageShapes[0].value);
	let prompt = $state('');
	// The pictures to send, with a local preview of each
	let attached = $state([]);
	let busy = $state(false);
	let error = $state('');

	const picked = $derived(data.models.find((item) => item.id === model));
	// Attached pictures can add to the price, so it follows them.
	const priceText = (item) => `${item.atMost ? 'up to ' : ''}${money(imageCost(item.price, attached.length))}`;
	const modelItems = $derived(data.models.map((item) => ({ value: item.id, label: item.label, sub: priceText(item) })));

	function attach(event) {
		const room = mostReferences - attached.length;
		const files = [...event.currentTarget.files];
		error = files.length > room ? `You can attach up to ${mostReferences} pictures.` : '';
		attached.push(...files.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) })));
		event.currentTarget.value = '';
	}

	function detach(index) {
		URL.revokeObjectURL(attached[index].url);
		attached.splice(index, 1);
	}

	onDestroy(() => attached.forEach((item) => URL.revokeObjectURL(item.url)));

	// The prompt and the pictures stay after an image is made, so it is easy to try again.
	const submit = ({ formData }) => {
		formData.delete('references');
		for (const item of attached) formData.append('references', item.file);
		busy = true;
		error = '';
		return async ({ result, update }) => {
			await update({ reset: false });
			busy = false;
			if (result.type === 'failure') error = result.data?.error ?? 'Could not make the image.';
			else if (result.type === 'error') error = 'Could not make the image.';
		};
	};
</script>

<PageHeader title="Images" text="Attach pictures, say what you want, get an image." icon={ImageIcon} />

<form class="panel mt-8 flex flex-col gap-6" method="post" action="?/make" enctype="multipart/form-data" use:enhance={submit}>
	<div>
		<p class="label">Your pictures (optional)</p>
		<div class="flex flex-wrap items-center gap-4">
			{#each attached as item, index (item.url)}
				<div class="relative size-24 overflow-hidden rounded-lg border border-line bg-canvas">
					<img class="size-full object-contain" src={item.url} alt={item.file.name} />
					<button
						class="btn btn-small btn-icon absolute top-1 right-1 size-6 border-line-strong bg-canvas/90"
						type="button"
						aria-label="Remove {item.file.name}"
						title="Remove"
						onclick={() => detach(index)}
						disabled={busy}
					>
						<X />
					</button>
					<span class="absolute bottom-1 left-1 rounded bg-canvas/90 px-1 text-xs">{index + 1}</span>
				</div>
			{/each}
			{#if attached.length < mostReferences}
				<label class="btn has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent">
					<Plus />
					Add pictures
					<input class="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onchange={attach} />
				</label>
			{/if}
		</div>
		<p class="hint mt-2">In the prompt you can say "picture 1", "picture 2" and so on.</p>
	</div>

	<label class="block">
		<span class="label">Prompt</span>
		<textarea
			class="input min-h-32"
			name="prompt"
			maxlength="4000"
			placeholder="The man in picture 1 holding the jar in picture 2, in a bright bathroom, phone selfie"
			bind:value={prompt}
		></textarea>
	</label>

	<div class="flex flex-wrap gap-6">
		<div>
			<p class="label">Model</p>
			<Choices label="Model" name="model" items={modelItems} bind:value={model} />
		</div>
		<div>
			<p class="label">Shape</p>
			<Choices label="Shape" name="shape" variant="segment" items={imageShapes} bind:value={shape} />
		</div>
	</div>

	<input type="hidden" name="confirmed" value={picked ? imageCost(picked.price, attached.length) : ''} />
	<div class="flex flex-wrap items-center gap-4">
		<button class="btn btn-primary h-12 px-6 max-md:w-full" disabled={busy || !data.hasKey || !picked || !prompt.trim()}>
			<ImageIcon />
			{busy ? 'Making your image' : picked ? `Generate · ${priceText(picked)}` : 'Generate'}
		</button>
		<p class="hint">
			{#if !data.hasKey}
				Add your OpenRouter API key in <a class="text-ink underline underline-offset-4" href="/settings">Settings</a> first.
			{:else if !data.models.length}
				OpenRouter can't be reached right now. Reload in a moment.
			{:else if busy}
				This can take a few minutes. Stay on this page.
			{:else}
				{#if picked?.atMost}This model charges by detail, so the price is the most it should cost. The real charge shows under the picture.{/if}
				Paid with your OpenRouter credits. Spent this month: {money(data.budget.spent)} of {money(data.budget.limit)}.
			{/if}
		</p>
	</div>
	{#if error}<FormError message={error} />{/if}
</form>

{#if data.pictures.length}
	<section class="panel mt-6">
		<h2 class="subheading">Your images</h2>
		<ul class="mt-6 grid grid-cols-3 gap-6 max-md:grid-cols-1">
			{#each data.pictures as picture (picture.id)}
				<li class="flex min-w-0 flex-col gap-2">
					<a class="card block overflow-hidden bg-canvas" href="/files/{picture.file}" target="_blank" rel="noreferrer" aria-label="Open full size">
						<img class="aspect-square w-full object-contain" src="/files/{picture.file}" alt={picture.prompt} />
					</a>
					<p class="line-clamp-2 text-xs" title={picture.prompt}>{picture.prompt}</p>
					<p class="hint tabular-nums">{picture.modelLabel} · {picture.shape} · {money(picture.cost)}</p>
					<div class="mt-auto flex flex-wrap gap-2">
						<a class="btn btn-small" href="/files/{picture.file}" download="image-{picture.id}.{picture.file.split('.').pop()}">
							<Download />
							Download
						</a>
						<button class="btn btn-small" type="button" onclick={() => (prompt = picture.prompt)}>Use prompt</button>
						<form method="post" action="?/remove" use:enhance>
							<input type="hidden" name="picture" value={picture.id} />
							<ConfirmButton class="btn-small" label="Delete" icon={Trash2} iconOnly />
						</form>
					</div>
				</li>
			{/each}
		</ul>
	</section>
{/if}
