<script>
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Choices from './Choices.svelte';

	let { field, value = '' } = $props();

	let current = $derived(value);
	const options = $derived(
		(field.options ?? []).map((option) => (typeof option === 'string' ? { value: option, label: option } : option))
	);
	// A group of buttons can't sit inside a label.
	const tag = $derived(field.type === 'segment' ? 'div' : 'label');
</script>

<svelte:element this={tag} class={['block', field.wide && 'col-span-full']}>
	<span class="label">
		{field.label}
		{#if field.type === 'range'}
			<span class="tracking-normal text-ink normal-case tabular-nums">
				{field.unit ? `${current} ${field.unit}` : `${Number(current).toFixed(2)}x`}
			</span>
		{/if}
	</span>

	{#if field.type === 'textarea'}
		<textarea class="input" name={field.name} rows={field.rows} maxlength={field.maxlength} placeholder={field.placeholder} {value}></textarea>
	{:else if field.type === 'select'}
		<span class="relative block">
			<select class="input" name={field.name} {value}>
				{#each options as option (option.value)}
					<option value={option.value}>{option.label}</option>
				{/each}
			</select>
			<ChevronDown class="pointer-events-none absolute top-3 right-4" />
		</span>
	{:else if field.type === 'segment'}
		<Choices label={field.label} name={field.name} variant="segment" items={options} bind:value={current} />
	{:else if field.type === 'range'}
		<input
			class="h-10 w-full cursor-pointer"
			type="range"
			name={field.name}
			min={field.min}
			max={field.max}
			step={field.step}
			{value}
			oninput={(event) => (current = event.currentTarget.value)}
		/>
	{:else}
		<input
			class="input"
			type={field.type ?? 'text'}
			name={field.name}
			min={field.min}
			max={field.max}
			step={field.step}
			placeholder={field.placeholder}
			required={field.required}
			autocomplete={field.type === 'password' ? 'new-password' : 'off'}
			{value}
		/>
	{/if}

	{#if field.hint}<span class="hint mt-2 block">{field.hint}</span>{/if}
</svelte:element>
