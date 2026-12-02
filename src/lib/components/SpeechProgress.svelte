<script>
	import { onMount } from 'svelte';
	import Progress from './Progress.svelte';

	let { onidle } = $props();
	let status = $state(null);

	onMount(() => {
		const timer = setInterval(async () => {
			const response = await fetch('/speech').catch(() => null);
			if (!response?.ok) return;
			status = (await response.json()).status;
			if (!status) onidle?.();
		}, 400);
		return () => clearInterval(timer);
	});
</script>

<Progress label={status?.label ?? 'Working'} fraction={status?.fraction ?? null} />
