<script>
	import Field from './Field.svelte';
	import { captionLooks, styleFields } from '#lib/config.js';

	// How the captions look. `values` is the editor's own copy of the style settings.
	let { kind, fonts, values = $bindable(), onchange, oninput } = $props();

	const fields = $derived(styleFields(kind, fonts));

	function change(event) {
		const { name, value } = event.target;
		if (name in values) values[name] = value;
		if (event.type === 'input' && event.target.type === 'range') oninput();
		else if (event.type === 'change') onchange();
	}
</script>

<div class="grid grid-cols-2 gap-4 max-md:grid-cols-1" oninput={change} onchange={change}>
	{#each fields as field (field.name)}
		{#if field.type === 'looks'}
			<div class="col-span-full">
				<p class="label">{field.label}</p>
				<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label={field.label}>
					{#each captionLooks as look (look.value)}
						<label
							class={[
								'flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-2 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
								values[field.name] === look.value ? 'border-accent bg-raised' : 'border-line hover:bg-raised'
							]}
						>
							<input class="sr-only" type="radio" name={field.name} value={look.value} checked={values[field.name] === look.value} />
							<span
								class="rounded-md border border-line-strong px-2 py-1 text-sm leading-none font-extrabold"
								style:color={look.text}
								style:background-color={look.box ?? '#3f3f46'}
								style:opacity={look.see ? 1 - look.see / 2 : 1}
								style:-webkit-text-stroke={look.edge ? `3px ${look.edge}` : null}
								style:paint-order="stroke fill"
								style:text-shadow={look.halo ? '0 0 4px #000' : null}>Aa</span
							>
							<span class="hint text-center">{look.label}</span>
						</label>
					{/each}
				</div>
			</div>
		{:else}
			<div class={field.type === 'select' ? '' : 'col-span-full'}>
				<Field {field} value={values[field.name]} />
			</div>
		{/if}
	{/each}
</div>
