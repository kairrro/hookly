<script>
	import './layout.css';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { nav } from '#lib/config.js';
	import { money } from '#lib/money.js';

	let { data, children } = $props();

	const current = $derived(
		nav.find((item) => (item.href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(item.href)))
	);
	const title = $derived([page.data.record?.name, current?.label, 'Hookly Studio'].filter(Boolean).join(' · '));
	const used = $derived(data.budget.limit > 0 ? Math.min(100, (data.budget.spent / data.budget.limit) * 100) : 100);
</script>

<svelte:head>
	<title>{title}</title>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="flex min-h-screen max-md:flex-col">
	<aside class="sticky top-0 flex h-screen w-56 shrink-0 flex-col gap-6 border-r border-line bg-panel p-4 max-md:static max-md:h-auto max-md:w-full max-md:gap-4 max-md:border-r-0 max-md:border-b">
		<div class="flex items-center gap-2 px-2 pt-2">
			<span class="tile"><img class="size-5" src={favicon} alt="" /></span>
			<span class="subheading">Hookly Studio</span>
		</div>
		<nav class="flex flex-col gap-1 max-md:flex-row">
			{#each nav as item (item.href)}
				{@const active = current === item}
				<a
					class={[
						'relative flex h-10 items-center gap-2 rounded-lg px-4 font-medium transition-colors duration-150 max-md:h-auto max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:px-1 max-md:py-2 max-md:text-center max-md:text-xs',
						active ? 'bg-raised text-ink' : 'text-muted hover:bg-raised hover:text-ink'
					]}
					href={item.href}
					aria-current={active ? 'page' : undefined}
				>
					{#if active}<span class="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-accent max-md:hidden"></span>{/if}
					<item.icon class={active ? 'text-accent' : ''} />
					{item.label}
				</a>
			{/each}
		</nav>

		<a class="mt-auto block rounded-xl border border-line bg-canvas p-4 transition-colors duration-150 hover:border-line-strong max-md:hidden" href="/settings">
			<span class="label mb-2">This month</span>
			<span class="font-semibold tabular-nums">{money(data.budget.spent)}</span>
			<span class="hint tabular-nums">of {money(data.budget.limit)}</span>
			<span class="mt-2 block h-1 overflow-hidden rounded-full bg-raised">
				<span class={['block h-full', used >= 100 ? 'bg-danger' : 'bg-ink']} style:width="{used}%"></span>
			</span>
		</a>
	</aside>

	<main class="min-w-0 flex-1 p-8 max-md:px-4 max-md:py-6">
		<div class="mx-auto max-w-4xl">
			{@render children()}
		</div>
	</main>
</div>
