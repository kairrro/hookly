<script>
	import SearchX from '@lucide/svelte/icons/search-x';
	import { page } from '$app/state';
	import Empty from '#lib/components/Empty.svelte';
	import { nav } from '#lib/config.js';

	const section = $derived(nav.findLast((item) => page.url.pathname.startsWith(item.href)) ?? nav[0]);
</script>

<Empty title={page.status === 404 ? 'Not found' : 'Something went wrong'} text={page.error?.message} icon={SearchX}>
	<a class="btn btn-primary" href={section.href}>Back to {section.label}</a>
</Empty>
