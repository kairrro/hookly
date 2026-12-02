<script>
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import FormError from './FormError.svelte';

	// The added fonts. Choosing files submits the form called "add-font", which sits outside this one.
	let { fonts, busy, error, onremove } = $props();
</script>

<div class="mt-6">
	{#if fonts.length}
		<ul class="divide-y divide-line rounded-lg border border-line bg-canvas">
			{#each fonts as font (font.file)}
				<li class="flex items-center justify-between gap-4 px-4 py-2">
					<span class="min-w-0">
						<span class="block truncate font-medium">{font.name}</span>
						<span class="hint block">
							{font.file}{font.variable ? ' · Variable font: only its default weight shows. Add a single-weight file for bold.' : ''}
						</span>
					</span>
					<button class="btn btn-small" type="button" onclick={() => onremove(font)}>
						<Trash2 />
						Remove
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="hint">No added fonts yet. Arial Black, Impact and other Windows fonts are always there.</p>
	{/if}

	<div class="mt-4 flex flex-wrap items-center gap-4">
		<label class={['btn has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent', busy && 'pointer-events-none opacity-50']}>
			<Plus />
			{busy ? 'Adding' : 'Add fonts'}
			<input
				class="sr-only"
				type="file"
				name="font"
				form="add-font"
				accept=".ttf,.otf,.ttc"
				multiple
				onchange={(event) => event.currentTarget.form.requestSubmit()}
			/>
		</label>
		<p class="hint min-w-0 flex-1">
			TrueType or OpenType files. Free ones are at fonts.google.com: download a family, unzip it, then add the weights you want.
		</p>
	</div>
	{#if error}<FormError message={error} class="mt-4" />{/if}
</div>
