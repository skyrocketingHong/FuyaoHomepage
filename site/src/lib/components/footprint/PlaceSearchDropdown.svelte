<script lang="ts">
	/**
	 * 地点搜索下拉组件
	 *
	 * 基于高德地图 PlaceSearch 插件提供地点搜索和选择功能。
	 *
	 * @prop searchQuery - 搜索关键词 (双向绑定)
	 * @prop onSelect - 选择地点时的回调
	 */
	import { glassSurface } from '$lib/utils/effect/glassScene';
	import { onDestroy, onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { fade } from 'svelte/transition';
	import { cubicInOut } from 'svelte/easing';
	import { t } from '$lib/i18n/store';
	import Search from 'lucide-svelte/icons/search';
	import Loader2 from 'lucide-svelte/icons/loader-circle';
	import { initPlaceSearch, searchPlaces, type PlaceSearchResult } from './map/core/placeSearch';
	import {
		anchoredPanel,
		panelContents,
		prefersReducedPanelMotion
	} from '$lib/utils/effect/anchoredPanel';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';

	let { searchQuery = $bindable(''), onSelect } = $props<{
		searchQuery?: string;
		onSelect: (result: PlaceSearchResult) => void;
	}>();

	// 搜索状态
	let isSearching = $state(false);
	let searchResults = $state<PlaceSearchResult[]>([]);
	let placeSearchInstance: Awaited<ReturnType<typeof initPlaceSearch>>['placeSearch'] | null = null;
	let input = $state<HTMLInputElement>();
	let menu = $state<HTMLDivElement>();
	let highlighted = $state.raw<HTMLElement | null>(null);
	let listSettled = $state(false);
	let duration = $state(350);
	let request = 0;
	const rows = $derived.by(() => {
		const occurrences: Record<string, number> = Object.create(null);
		return searchResults.map((result) => {
			const id = result.id || `${result.name}:${result.location.lng}:${result.location.lat}`;
			const occurrence = (occurrences[id] = (occurrences[id] ?? 0) + 1);
			return { id: `${id}:${occurrence}`, result };
		});
	});

	function inputEdge() {
		const bounds = input?.getBoundingClientRect();
		return bounds ? new DOMRect(bounds.left, bounds.bottom, bounds.width, 1) : null;
	}

	function inputDuration(keyboard: boolean) {
		return matchMedia('(width < 768px)').matches ? (keyboard ? 350 : 390) : keyboard ? 200 : 260;
	}

	onDestroy(() => {
		request++;
	});

	onMount(async () => {
		try {
			const { placeSearch } = await initPlaceSearch();
			placeSearchInstance = placeSearch;
		} catch (e) {
			console.error('地点搜索插件初始化失败:', e);
		}
	});

	/**
	 * 执行搜索
	 */
	async function handleSearch() {
		if (!searchQuery || !placeSearchInstance) return;

		const current = ++request;
		const query = searchQuery;
		duration = inputDuration(true);
		isSearching = true;
		try {
			const results = await searchPlaces(placeSearchInstance, query);
			if (request === current && searchQuery === query) {
				const focused = document.activeElement;
				const hadFocus = focused instanceof HTMLElement && menu?.contains(focused);
				const key = hadFocus ? focused.dataset.poiResult : undefined;
				highlighted = null;
				searchResults = results;
				if (key && !rows.some(({ id }) => id === key)) input?.focus({ preventScroll: true });
			}
		} finally {
			if (request === current) isSearching = false;
		}
	}

	/**
	 * 选择搜索结果
	 */
	function handleSelect(result: PlaceSearchResult, event: MouseEvent) {
		request++;
		duration = inputDuration(event.detail === 0);
		listSettled = false;
		highlighted = null;
		isSearching = false;
		searchQuery = result.name;
		searchResults = [];
		onSelect(result);
		if (event.detail === 0) input?.focus({ preventScroll: true });
	}
</script>

<div class="relative space-y-2">
	<label for="place-search" class="text-sm font-medium text-zinc-700 dark:text-zinc-300">
		{$t('footprint.generator.search_label')}
	</label>
	<div class="relative">
		<input
			id="place-search"
			bind:this={input}
			type="text"
			bind:value={searchQuery}
			placeholder={$t('footprint.generator.search_placeholder')}
			class="w-full rounded-lg border border-zinc-200 bg-transparent py-2 pr-4 pl-10 outline-none focus:ring-2 focus:ring-blue-500 dark:border-zinc-700"
			onkeydown={(e) => {
				if (e.key === 'Enter' && !e.isComposing) void handleSearch();
			}}
		/>
		<Search class="absolute top-2.5 left-3 text-zinc-400" size={18} />
		{#if isSearching}
			<Loader2 class="absolute top-2.5 right-3 animate-spin text-blue-500" size={18} />
		{/if}
	</div>

	<!-- 搜索结果下拉 -->
	{#if searchResults.length > 0}
		<div
			bind:this={menu}
			use:glassSurface={'overlay'}
			class="content-corners absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
			transition:anchoredPanel={{ anchor: inputEdge(), duration, fromRadius: 0.5 }}
			onintroend={() => (listSettled = true)}
			onoutrostart={() => (listSettled = false)}
		>
			<div
				class="relative isolate"
				class:poi-ready={listSettled}
				transition:panelContents={{ duration, staggerRows: true }}
			>
				<span
					aria-hidden="true"
					class="pointer-events-none absolute origin-top-left rounded-md bg-accent/40"
					use:selectionIndicator={{
						target: listSettled ? highlighted : null,
						stretch: false,
						duration: 150,
						keyboardDuration: 120
					}}
					hidden
				></span>
				{#each rows as { id, result } (id)}
					<button
						type="button"
						data-poi-result={id}
						data-selection-option
						class="relative w-full border-b border-zinc-100 px-4 py-2 text-left text-sm last:border-0 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-700"
						animate:flip={{
							duration: prefersReducedPanelMotion() ? 0 : duration,
							easing: cubicInOut
						}}
						in:fade={{
							duration: prefersReducedPanelMotion() ? 150 : duration / 2,
							delay: prefersReducedPanelMotion() ? 0 : duration / 2
						}}
						out:fade={{ duration: prefersReducedPanelMotion() ? 150 : duration * 0.3 }}
						onpointerenter={(event) => {
							if (event.pointerType === 'mouse') highlighted = event.currentTarget;
						}}
						onpointercancel={() => (highlighted = null)}
						onpointerleave={() => (highlighted = null)}
						onfocus={(event) => {
							if (event.currentTarget.matches(':focus-visible')) highlighted = event.currentTarget;
						}}
						onblur={() => (highlighted = null)}
						onclick={(event) => handleSelect(result, event)}
					>
						<div class="font-medium">{result.name}</div>
						<div class="truncate text-xs text-zinc-500">{result.address || result.district}</div>
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	@media (hover: hover) {
		.poi-ready:global([data-selection-ready]) button:hover {
			background-color: transparent;
		}
	}
</style>
