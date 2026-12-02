<script>
	import ConfirmButton from './ConfirmButton.svelte';

	let { options, script, loading, onuse } = $props();

	// The hook is the first line of the script, so an option is the two joined.
	const matches = (option) => [option.hook, option.script].filter(Boolean).join('\n') === script;
	// Replacing text the user wrote or edited takes a second click.
	const ownText = $derived(Boolean(script.trim()) && !options.some(matches));
</script>

{#if loading}
	<div class="grid grid-cols-3 gap-4 max-md:grid-cols-1" role="status" aria-label="Writing scripts">
		{#each { length: 3 }}
			<div class="skeleton h-64"></div>
		{/each}
	</div>
{:else if options.length}
	<ul class="grid grid-cols-3 gap-4 max-md:grid-cols-1">
		{#each options as option, index (index)}
			<li class={['flex flex-col items-start gap-4 rounded-lg border bg-canvas p-4', matches(option) ? 'border-line-strong' : 'border-line']}>
				{#if option.angle}
					<span class="hint rounded-lg border border-line bg-raised px-2 py-1 text-ink">{option.angle}</span>
				{/if}
				<p class="font-medium">{option.hook}</p>
				<p class="grow whitespace-pre-line text-muted">{option.script}</p>
				{#if matches(option)}
					<span class="flex h-10 items-center gap-2 text-xs font-medium text-done">
						<span class="size-2 rounded-full bg-done"></span>
						In the editor
					</span>
				{:else if ownText}
					<ConfirmButton type="button" label="Use this" confirm="Replace your script?" onconfirm={() => onuse(option)} />
				{:else}
					<button class="btn" type="button" onclick={() => onuse(option)}>Use this</button>
				{/if}
			</li>
		{/each}
	</ul>
{/if}
