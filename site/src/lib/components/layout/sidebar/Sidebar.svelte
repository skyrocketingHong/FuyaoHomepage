<script lang="ts">
	/** Divided navigation with an optional page list. The background view supplies only the list. */
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { SvelteMap } from 'svelte/reactivity';
	import PanelLeft from 'lucide-svelte/icons/panel-left';
	import ListTree from 'lucide-svelte/icons/list-tree';
	import { navItems } from '$lib/config/index';
	import { t } from '$lib/i18n/store';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { isActiveRoute } from '$lib/utils/domain/nav';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import BottomInfo from '../bottom-info/BottomInfo.svelte';
	import SidebarItem from './Item.svelte';
	import SidebarList from './SidebarList.svelte';

	let { showNavigation = true }: { showNavigation?: boolean } = $props();
	const rail = $derived(sidebarState.rail);
	const activeHref = $derived(
		navItems.find((item) => isActiveRoute(page.url.pathname, item.href))?.href
	);
	const toggleLabel = $derived($t(rail ? 'layout.sidebar.expand' : 'layout.sidebar.collapse'));
	const listLabel = $derived($t(sidebarState.listTitle || 'nav.list'));
	const scrollPositions = new SvelteMap<string, number>();
	let list = $state<HTMLElement>();
	let foldButton: HTMLButtonElement;
	let paneButton = $state<HTMLButtonElement>();
	let frame: HTMLElement;
	let animated = $state(false);
	let tooltip = $state<{ label: string; top: number }>();
	let motion: Animation | undefined;

	function hint(event: Event, label: string) {
		if (!rail || !(event.currentTarget instanceof HTMLElement)) return;
		const row = event.currentTarget.getBoundingClientRect();
		tooltip = { label, top: row.top + row.height / 2 };
	}
	function clearHint() {
		tooltip = undefined;
	}

	function closePanel() {
		if (sidebarState.paneOpen) paneButton?.focus({ preventScroll: true });
		if (sidebarState.peek) foldButton.focus({ preventScroll: true });
		sidebarState.dismissList();
	}

	async function togglePane() {
		clearHint();
		if (sidebarState.paneOpen) return closePanel();
		sidebarState.paneOpen = true;
		await tick();
		list?.querySelector('button')?.focus({ preventScroll: true });
	}

	async function fold() {
		clearHint();
		animated = true;
		const column = showNavigation
			? document.querySelector<HTMLElement>('[data-content-column]')
			: null;
		const start = column?.getBoundingClientRect().left;
		motion?.cancel();
		sidebarState.toggleFold();
		await tick();
		// Lay out the final column once. Do not transform the map's fixed viewport.
		if (!column || start === undefined || column.querySelector('.map-viewport')) return;
		const delta = start - column.getBoundingClientRect().left;
		if (!delta) return;
		motion = prefersReducedMotion.current
			? column.animate([{ opacity: 0.8 }, { opacity: 1 }], 150)
			: column.animate([{ translate: delta + 'px' }, { translate: '0px' }], {
					duration: 560,
					easing: 'cubic-bezier(.32,.72,0,1)'
				});
	}

	function handleKey(event: KeyboardEvent) {
		if (event.defaultPrevented || event.isComposing || frame.closest('[inert]')) return;
		if (event.key === 'Escape' && (sidebarState.peek || sidebarState.paneOpen)) {
			event.preventDefault();
			closePanel();
			return;
		}
		if (
			event.code !== 'KeyB' ||
			!event.altKey ||
			!event.shiftKey ||
			event.metaKey ||
			event.ctrlKey ||
			event.repeat
		)
			return;
		if (
			event.target instanceof Element &&
			event.target.closest(
				'input, textarea, select, [contenteditable], [role="textbox"], dialog, [role="dialog"]:not([data-background-info-view])'
			)
		)
			return;
		event.preventDefault();
		foldButton.focus({ preventScroll: true });
		void fold();
	}

	beforeNavigate(() => {
		if (list) scrollPositions.set(page.url.pathname, list.scrollTop);
	});
	afterNavigate(async ({ type, to }) => {
		clearHint();
		await tick();
		if (list && type === 'popstate' && to)
			list.scrollTop = scrollPositions.get(to.url.pathname) ?? 0;
	});

	$effect(() => {
		const id = sidebarState.activeId;
		const viewport = list;
		if (!id || !viewport) return;
		void tick().then(() => {
			const row = viewport.querySelector('[data-id="' + CSS.escape(id) + '"]');
			if (!row) return;
			const box = row.getBoundingClientRect();
			const bounds = viewport.getBoundingClientRect();
			const gap = Math.min(60, bounds.height / 4);
			const top = box.top - bounds.top - gap;
			const bottom = box.bottom - bounds.bottom + gap;
			if (top < 0 || bottom > 0)
				viewport.scrollBy({
					top: top < 0 ? top : bottom,
					behavior: prefersReducedMotion.current ? 'instant' : 'smooth'
				});
		});
	});
</script>

<svelte:window
	onkeydown={handleKey}
	onresize={clearHint}
	onpointerdown={(event) => {
		if (
			(sidebarState.peek || (sidebarState.paneOpen && matchMedia('(width < 964px)').matches)) &&
			event.target instanceof Node &&
			!frame.contains(event.target)
		)
			closePanel();
	}}
/>

<div
	bind:this={frame}
	class="divided-sidebar pointer-events-auto relative flex h-full"
	class:rail
	class:animated
	class:peek={sidebarState.peek}
>
	<LiquidGlass
		variant="panel"
		flat
		class="sidebar-surface h-full shrink-0 rounded-none border-e border-border/40 p-0 shadow-none!"
	>
		<div class="flex h-full min-h-0 flex-col py-3">
			<div class="mb-2 flex h-9 shrink-0 items-center justify-end px-4">
				{#if showNavigation}
					<h2 class="sidebar-section-title sidebar-caption me-auto whitespace-nowrap">
						<Crossfade key={$t('layout.sidebar.navigation')} inline
							><span>{$t('layout.sidebar.navigation')}</span></Crossfade
						>
					</h2>
				{/if}
				<button
					bind:this={foldButton}
					type="button"
					class="sidebar-control absolute end-[15px] flex size-9 items-center justify-center rounded-lg hover:bg-accent/40"
					aria-expanded={!rail}
					aria-label={toggleLabel}
					title={toggleLabel + ' (Alt+Shift+B)'}
					aria-keyshortcuts="Alt+Shift+B"
					onclick={fold}
				>
					<PanelLeft class="rtl:-scale-x-100" size={20} aria-hidden="true" />
				</button>
			</div>

			{#if showNavigation}
				<nav
					class="sidebar-nav min-h-0 shrink overflow-x-hidden overflow-y-auto px-4"
					aria-label={$t('layout.sidebar.navigation')}
					onscroll={clearHint}
				>
					<div class="sidebar-navigation-track relative isolate flex flex-col gap-1">
						<span
							aria-hidden="true"
							class="pointer-events-none absolute origin-top-left rounded-lg bg-primary/10"
							use:selectionIndicator={{
								key: activeHref,
								axis: 'y',
								duration: 280,
								keyboardDuration: 180
							}}
							hidden
						></span>
						{#each navItems as item (item.href)}
							{@const selected = activeHref === item.href}
							{@const label = $t(item.i18nKey)}
							<SidebarItem
								href={item.href}
								icon={item.icon}
								{label}
								isActive={selected}
								class="relative"
								data-main-navigation="desktop"
								data-selection-option
								data-selection-active={selected ? '' : undefined}
								aria-current={selected ? 'page' : undefined}
								aria-label={label}
								onpointerenter={(event: PointerEvent) => hint(event, label)}
								onpointerleave={clearHint}
								onfocus={(event: FocusEvent) => hint(event, label)}
								onblur={clearHint}
							/>
						{/each}
					</div>
				</nav>
			{/if}

			{#if sidebarState.listComponent}
				{#if rail}
					<button
						type="button"
						bind:this={paneButton}
						class="ms-4 mt-3 flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-accent/40"
						class:bg-accent={sidebarState.paneOpen}
						aria-label={listLabel}
						aria-expanded={sidebarState.paneOpen}
						onpointerenter={(event) => hint(event, listLabel)}
						onpointerleave={clearHint}
						onfocus={(event) => hint(event, listLabel)}
						onblur={clearHint}
						onclick={togglePane}
					>
						<ListTree size={20} aria-hidden="true" />
					</button>
				{:else}
					<ScrollContainer
						bind:ref={list}
						class="sidebar-wide mt-3 min-h-0 flex-1 overflow-y-auto px-3"
					>
						<SidebarList />
					</ScrollContainer>
				{/if}
			{/if}
			<div class="sidebar-wide sidebar-caption mt-auto shrink-0 px-3" inert={rail}>
				<BottomInfo
					direction="vertical"
					infoComponent={sidebarState.extraInfoComponent}
					infoComponentProps={{ ...sidebarState.extraInfoProps }}
					infoKey={sidebarState.extraInfoKey || 'default'}
				/>
			</div>
		</div>
	</LiquidGlass>
	{#if rail && sidebarState.paneOpen && sidebarState.listComponent}
		<LiquidGlass
			variant="panel"
			flat
			gpuBlur={false}
			class="h-full w-[var(--sidebar-pane-width)] shrink-0 rounded-none border-e border-border/40 p-0 shadow-none!"
		>
			<ScrollContainer bind:ref={list} class="h-full overflow-y-auto overscroll-contain p-3">
				<SidebarList close={closePanel} />
			</ScrollContainer>
		</LiquidGlass>
	{/if}
	{#if rail && tooltip}
		<span
			aria-hidden="true"
			style:top={tooltip.top + 'px'}
			class="pointer-events-none fixed start-[calc(var(--sidebar-rail-width)+6px)] z-30 -translate-y-1/2 rounded-md bg-foreground px-2 py-1 text-sm text-background"
		>
			<Crossfade inline key={tooltip.label}><span>{tooltip.label}</span></Crossfade>
		</span>
	{/if}
</div>

<style>
	.divided-sidebar {
		--surface-width: var(--sidebar-expanded-width);
		width: max-content;
	}
	.rail,
	:global(html[data-sidebar-folded]) .divided-sidebar:not(.peek) {
		--surface-width: var(--sidebar-rail-width);
	}
	@media (width < 840px) {
		.divided-sidebar:not(.peek) {
			--surface-width: var(--sidebar-rail-width);
		}
	}
	.divided-sidebar :global(.sidebar-surface) {
		width: var(--surface-width);
	}
	.animated :global(.sidebar-surface) {
		transition: width 560ms cubic-bezier(0.32, 0.72, 0, 1);
	}
	.divided-sidebar :global(.sidebar-wide) {
		width: calc(var(--sidebar-expanded-width) - 1px);
	}
	.sidebar-nav {
		flex-basis: min(236px, 35dvh);
		scrollbar-width: none;
	}
	.sidebar-nav :global(.sidebar-item-base) {
		padding-inline: 8px;
		white-space: nowrap;
	}
	.sidebar-nav :global(.sidebar-item-base > span:not([aria-hidden])) {
		flex: none;
		width: calc(var(--sidebar-expanded-width) - 84px);
	}
	.sidebar-section-title {
		padding-inline: 8px;
	}
	.animated .sidebar-caption,
	.animated .sidebar-nav :global(.sidebar-item-base > span:not([aria-hidden])) {
		transition: opacity 240ms ease 280ms;
	}
	.rail .sidebar-caption,
	.rail .sidebar-nav :global(.sidebar-item-base > span:not([aria-hidden])) {
		opacity: 0;
		transition-delay: 0ms;
	}
	.rail .sidebar-wide {
		display: none;
	}
	.sidebar-navigation-track:global([data-selection-ready]) :global(.sidebar-item-active) {
		background-color: transparent;
		transition-property: color;
	}
	@media (prefers-reduced-motion: reduce) {
		.animated :global(.sidebar-surface) {
			transition: none;
		}
		.animated .sidebar-caption,
		.animated .sidebar-nav :global(.sidebar-item-base > span:not([aria-hidden])) {
			transition: opacity 150ms;
		}
	}
</style>
