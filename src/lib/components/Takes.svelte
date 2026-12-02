<script>
	import Check from '@lucide/svelte/icons/check';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import { money } from '#lib/money.js';

	// Each line's takes side by side: play them, then pick one.
	let { lines, disabled } = $props();

	let player = $state();
	let playing = $state(null);
	let loaded = null;

	function toggle(take) {
		if (playing === take.id) return player.pause();
		loaded = take.id;
		player.src = `/files/${take.file}`;
		player.play().catch(() => {});
	}
</script>

<audio bind:this={player} onplay={() => (playing = loaded)} onpause={() => (playing = null)}></audio>

<ol class="flex flex-col gap-6">
	{#each lines as line (line.position)}
		<li>
			<div class="flex flex-wrap items-start justify-between gap-2">
				<p class="min-w-0 flex-1">
					<span class="hint mr-2 tabular-nums">Shot {line.position + 1}</span>{line.text}
				</p>
				<button class="btn btn-small" formaction="?/takes" name="line" value={line.position} {disabled}>
					<RefreshCw />
					New takes
				</button>
			</div>

			{#if !line.takes.length}
				<p class="hint mt-2">No takes yet.</p>
			{:else}
				<ul class="mt-2 grid grid-cols-3 gap-2 max-md:grid-cols-1">
					{#each line.takes as take, index (take.id)}
						{@const picked = take.id === line.picked}
						<li class={['flex flex-col gap-2 rounded-lg border p-2', picked ? 'border-accent bg-raised' : 'border-line']}>
							<div class="flex items-center gap-2">
								<button
									class="btn btn-small btn-icon"
									type="button"
									aria-label="{playing === take.id ? 'Pause' : 'Play'} take {index + 1} of shot {line.position + 1}"
									onclick={() => toggle(take)}
								>
									{#if playing === take.id}<Pause />{:else}<Play />{/if}
								</button>
								<span class="min-w-0 flex-1">
									<span class="block font-medium">Take {index + 1}</span>
									<span class="hint block tabular-nums">{take.duration.toFixed(1)} s{take.cost ? ` · ${money(take.cost)}` : ''}</span>
								</span>
								{#if picked}
									<span class="flex items-center gap-2 pr-2 text-xs font-medium"><Check class="text-accent" />Picked</span>
								{:else}
									<button class="btn btn-small" formaction="?/pick" name="take" value={take.id} {disabled}>Pick</button>
								{/if}
							</div>
							<p class="hint">{take.voice}</p>
							{#if take.note}<p class="hint">{take.note}</p>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</li>
	{/each}
</ol>
