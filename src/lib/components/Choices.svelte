<script>
	let { label, name, items, value = $bindable(), variant = 'card', onpick } = $props();

	const sizes = {
		chip: 'h-10 gap-2 px-4',
		card: 'gap-4 p-2 pr-4',
		photo: 'size-24 overflow-hidden',
		segment: 'h-8 px-4 text-xs max-md:px-2',
		// Equal buttons across the width
		tabs: 'h-8 flex-1 justify-center px-1 text-xs'
	};

	function pick(next) {
		value = next;
		onpick?.(next);
	}
</script>

<div class="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
	{#each items as item (item.value)}
		<label
			class={[
				'flex cursor-pointer items-center rounded-lg border font-medium transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
				sizes[variant],
				value === item.value ? 'border-accent bg-raised' : 'border-line text-muted hover:bg-raised hover:text-ink',
				item.disabled && 'pointer-events-none opacity-50'
			]}
		>
			<input
				class="sr-only"
				type="radio"
				{name}
				value={item.value}
				checked={value === item.value}
				disabled={item.disabled}
				aria-label={item.label ? undefined : item.alt}
				onchange={() => pick(item.value)}
			/>
			{#if item.image}
				<img
					class={[variant === 'photo' ? 'size-full object-contain' : 'rounded-lg bg-canvas object-cover', variant === 'chip' && 'size-6', variant === 'card' && 'size-12']}
					src="/files/{item.image}"
					alt=""
				/>
			{/if}
			{#if item.label}
				<span>
					<span class={['block', value === item.value && 'text-ink']}>{item.label}</span>
					{#if item.sub}<span class="hint block font-normal">{item.sub}</span>{/if}
				</span>
			{/if}
		</label>
	{/each}
</div>
