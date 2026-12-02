<script>
	import Plus from '@lucide/svelte/icons/plus';
	import { enhance } from '$app/forms';
	import Empty from './Empty.svelte';
	import FormError from './FormError.svelte';
	import PageHeader from './PageHeader.svelte';
	import { kinds } from '#lib/config.js';
	import { useForm } from '#lib/form.svelte.js';

	let { kind, records } = $props();

	const config = $derived(kinds[kind]);
	const add = useForm();
	const count = (number) => `${number} ${number === 1 ? 'image' : 'images'}`;
</script>

<!-- The form sits in the header, or in the empty state while there is nothing to list -->
{#snippet addForm()}
	<form class="flex gap-2 max-md:w-full max-md:flex-col" method="post" action="?/add" use:enhance={add.submit}>
		<input class="input w-64 max-md:w-full" name="name" aria-label="New {config.noun} name" placeholder="New {config.noun} name" required autocomplete="off" />
		<button class="btn btn-primary shrink-0" disabled={add.state.busy}><Plus />Add {config.noun}</button>
	</form>
{/snippet}

<PageHeader title={config.title} text={config.intro} icon={config.icon}>
	{#if records.length}{@render addForm()}{/if}
</PageHeader>

{#if add.state.error}<FormError message={add.state.error} class="mt-4" />{/if}

<div class="mt-8">
	{#if records.length}
		<ul class="grid grid-cols-3 gap-4 max-md:grid-cols-1">
			{#each records as record (record.id)}
				<li>
					<a class="card group flex h-full flex-col overflow-hidden" href="/{kind}/{record.id}">
						<span class="relative block aspect-square overflow-hidden bg-canvas">
							{#if record.image}
								<img class={['size-full transition-transform duration-150 group-hover:scale-105', config.images.fit]} src="/files/{record.image}" alt="" />
								<span class="badge absolute right-2 bottom-2">{count(record.imageCount)}</span>
							{:else}
								<span class="hint flex size-full items-center justify-center">No images yet</span>
							{/if}
						</span>
						<span class="block grow border-t border-line p-4">
							<span class="subheading block truncate">{record.name}</span>
							<span class="hint mt-1 block truncate">{record[config.summary] || 'No details yet'}</span>
							{#if config.images.min && record.imageCount < config.images.min}
								<span class="hint mt-2 flex items-center gap-2">
									<span class="size-2 shrink-0 rounded-full border border-muted"></span>
									Needs at least {config.images.min} face images
								</span>
							{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<Empty {...config.empty} icon={config.icon}>
			{@render addForm()}
		</Empty>
	{/if}
</div>
