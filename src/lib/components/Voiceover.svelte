<script>
	let { voiceover, length, stale } = $props();
</script>

<audio class="w-full" controls src="/files/{voiceover.file}"></audio>

<p class="hint mt-2">
	{voiceover.duration.toFixed(1)} s for a {length} s ad{voiceover.duration > length + 1 ? '. Shorten the script or raise the voice speed.' : ''}
</p>
{#if stale}
	<p class="hint mt-2 flex items-center gap-2">
		<span class="size-2 shrink-0 rounded-full border border-muted"></span>
		Out of date. Make the voiceover again.
	</p>
{/if}
