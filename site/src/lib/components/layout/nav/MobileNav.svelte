<script lang="ts">
	/** The six main destinations and the reader share one mobile navigation surface. */
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { navItems } from '$lib/config/index';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { isActiveRoute } from '$lib/utils/domain/nav';
	import { getPostUrl, type BlogPost } from '$lib/utils/domain/blog';
	import { t, locale } from '$lib/i18n/store';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import ChevronLeft from 'lucide-svelte/icons/chevron-left';
	import ChevronRight from 'lucide-svelte/icons/chevron-right';

	let { folded, expand } = $props<{ folded: boolean; expand: () => void }>();
	let active = $derived(navItems.find((item) => isActiveRoute(page.url.pathname, item.href)));
	let adjacent = $derived.by(() => {
		if (page.data.blogPageKind !== 'blog-article') return;
		const { posts, article } = page.data as { posts: BlogPost[]; article: { loadedFile: string } };
		const index = posts.findIndex((post) => post.file === article.loadedFile);
		if (index < 0 || posts.length < 2) return;
		return [-1, 1].map((delta) => posts[(index + delta + posts.length) % posts.length]);
	});

	function goTop(event: MouseEvent, href: string) {
		if (
			event.defaultPrevented ||
			event.button !== 0 ||
			event.metaKey ||
			event.altKey ||
			event.ctrlKey ||
			event.shiftKey ||
			!isActiveRoute(page.url.pathname, href)
		)
			return;
		event.preventDefault();
		window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? 'instant' : 'smooth' });
	}
</script>

<nav class="mobile-nav" aria-label={$t('layout.sidebar.navigation')}>
	{#if adjacent}
		<div inert={folded} class="dock-actions flex h-full p-1">
			{#each adjacent as post, index (index)}
				<a
					class="reader-key flex min-w-0 flex-1 items-center gap-1 rounded-full px-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary/60"
					href={resolve(getPostUrl({ ...post, category: post.category ?? '' }))}
					aria-label={$t(index ? 'blog.next_post' : 'blog.previous_post', { title: post.title })}
				>
					{#if !index}<ChevronLeft class="size-5 shrink-0" />{/if}
					<span class="flex-1 truncate">{post.title}</span>
					{#if index}<ChevronRight class="size-5 shrink-0" />{/if}
				</a>
			{/each}
		</div>
	{:else}
		<div
			inert={folded}
			class="dock-actions relative grid h-full w-full items-center p-0"
			style:grid-template-columns={'repeat(' + navItems.length + ',minmax(0,1fr))'}
		>
			<span
				aria-hidden="true"
				class="mobile-nav-indicator mobile-nav-shared-indicator absolute"
				use:selectionIndicator={{
					key: active?.href,
					insetProperty: '--mobile-nav-indicator-inset',
					duration: 320,
					keyboardDuration: 200,
					easing: 'ease-out'
				}}
				hidden
			></span>
			{#each navItems as item (item.href)}
				{@const selected = active === item}
				<a
					href={resolve(item.href as '/')}
					aria-current={selected ? 'page' : undefined}
					data-main-navigation="mobile"
					data-selection-option
					data-selection-active={selected ? '' : undefined}
					onclick={(event) => goTop(event, item.href)}
					class="mobile-nav-item group relative flex h-full min-w-0 items-center justify-center rounded-[20px] transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary/60 {selected
						? 'font-semibold text-[var(--theme-color)]'
						: 'text-[color-mix(in_oklab,var(--foreground)_62%,transparent)]'}"
				>
					{#if selected}
						<span
							aria-hidden="true"
							data-selection-fallback
							class="mobile-nav-indicator z-deep absolute"
						></span>
					{/if}
					<span
						class="pointer-events-none flex max-w-full min-w-0 flex-col items-center gap-[2px] transition-transform duration-200 motion-safe:group-active:scale-[0.97]"
					>
						<item.icon
							class="size-[var(--mobile-icon-size)] shrink-0"
							strokeWidth={selected ? 2.25 : 2}
						/>
						<span class="mobile-nav-label min-w-0 overflow-hidden">
							<Crossfade key={$locale} inline class="inline-grid max-w-full"
								><span class="block truncate">{$t(item.i18nKey)}</span></Crossfade
							>
						</span>
					</span>
				</a>
			{/each}
		</div>
	{/if}
	<button
		type="button"
		class="dock-expand"
		tabindex={folded ? 0 : -1}
		aria-hidden={!folded}
		aria-label={$t('nav.expand')}
		onclick={async (event) => {
			const nav = event.currentTarget.closest('nav');
			if (event.detail !== 0) event.currentTarget.blur();
			expand();
			if (event.detail === 0) {
				await tick();
				const link =
					nav?.querySelector<HTMLElement>('[aria-current="page"]') ?? nav?.querySelector('a');
				link?.focus({ preventScroll: true });
			}
		}}
	>
		{#if adjacent}
			<ChevronLeft size={20} /><ChevronRight size={20} />
		{:else if active}
			<active.icon size={20} strokeWidth={2.25} />
			<Crossfade key={$locale} inline><span>{$t(active.i18nKey)}</span></Crossfade>
		{/if}
	</button>
</nav>
