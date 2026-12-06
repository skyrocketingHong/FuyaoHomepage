<script lang="ts">
	/**
	 * 足迹列表组件
	 *
	 * 将足迹地点按年份分组并以树形结构展示。
	 *
	 * @prop places - 足迹地点数组
	 * @prop onSelect - 选择地点时的回调函数
	 */
	import { onMount, tick, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';
	import Marquee from '$lib/components/ui/display/Marquee.svelte';
	import SidebarTree from '$lib/components/layout/sidebar/SidebarTree.svelte';
	import type { SidebarItemType } from '$lib/types/sidebar';
	import type { FootprintIndices, City, Attraction, BasePlace } from '$lib/utils/domain/footprints';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { groupByYear } from '$lib/utils/datetime/date';
	import Calendar from 'lucide-svelte/icons/calendar';
	import MapPin from 'lucide-svelte/icons/map-pin';
	import { t } from '$lib/i18n/store';

	let { indices, onSelect } = $props<{
		indices: FootprintIndices;
		onSelect: (place: BasePlace) => void;
	}>();

	// 定义显示模式
	const MODES = [
		{ id: 'year', label: 'footprint.year', icon: Calendar },
		{ id: 'city', label: 'footprint.city', icon: MapPin }
	];

	onMount(() => {
		// 注册模式
		if (sidebarState.availableModes.length === 0) {
			sidebarState.availableModes = MODES;
		}
		// 默认模式
		if (!sidebarState.viewMode) {
			sidebarState.viewMode = 'year';
		}
	});

	const viewMode = $derived(sidebarState.viewMode || 'year');
	const cityIds = $derived(
		new SvelteSet(indices?.viewByCity.map((city: City) => String(city.id)) ?? [])
	);
	const treeItems = $derived.by((): SidebarItemType[] => {
		if (!indices) return [];

		// 直接从 sidebarState 获取 activeId，绕过 props 传递层级
		// 这是一个更稳健的依赖追踪方式，避免中间组件传递导致的信号丢失
		const currentActiveId = String(sidebarState.activeId ?? '');

		if (viewMode === 'year') {
			// 按年份分组视图
			const groups = indices.viewByYear;
			const sortedYears = Object.keys(groups).sort((a, b) => b.localeCompare(a));

			return sortedYears.map((year) => {
				const yearPlaces = groups[year];
				const items: SidebarItemType[] = yearPlaces.map((place: City) => ({
					label: place.title || $t('footprint.unknown'),
					onClick: () => onSelect(place),
					isActive: String(place.id) === currentActiveId,
					dataId: String(place.id), // 用于自动滚动匹配
					component: Marquee,
					componentProps: { text: place.title || $t('footprint.unknown') }
				}));

				return {
					id: `year-${year}`,
					label: `${year} (${yearPlaces.length})`,
					items: items,
					defaultExpanded: true
				};
			});
		} else {
			// 城市视图
			const cities = indices.viewByCity;

			return cities.map((city: City) => {
				const spots = city.children || [];
				const isCityActive = String(city.id) === currentActiveId;

				const spotsByYear = groupByYear(spots, (spot) => spot.visitDate, $t('footprint.unknown'));

				// Create nested items: City -> Year -> Spots
				const yearItems: SidebarItemType[] = spotsByYear.map(([year, yearSpots]) => {
					return {
						id: `city-${city.id}-year-${year}`,
						label: `${year} (${yearSpots.length})`,
						items: yearSpots.map((spot: Attraction) => ({
							label: spot.title || $t('footprint.unknown'),
							onClick: () => onSelect(spot),
							isActive: String(spot.id) === currentActiveId,
							dataId: String(spot.id), // 用于自动滚动匹配
							component: Marquee,
							componentProps: { text: spot.title || $t('footprint.unknown') }
						})),
						defaultExpanded: true
					};
				});

				// 城市本身也可以点击
				return {
					id: `city-${city.id}`,
					label: `${city.title} (${spots.length})`,
					items: yearItems,
					onClick: () => onSelect(city),
					isActive: isCityActive, // 高亮当前选中项
					dataId: String(city.id), // 用于自动滚动匹配
					defaultExpanded: true
				};
			});
		}
	});

	let container = $state<HTMLDivElement>();
	let previousMode: string | undefined;
	let duration = 280;
	let animationRevision = 0;
	let animations: Animation[] = [];

	function stopMotion() {
		for (const animation of animations) animation.cancel();
		animations = [];
	}

	function visibleRows(list: HTMLElement | null, viewport: DOMRect) {
		return Array.from(list?.querySelectorAll<HTMLElement>('[data-sidebar-tree-row]') ?? [])
			.map((node) => ({ node, rect: node.getBoundingClientRect() }))
			.filter(
				({ rect }) => rect.height > 0 && rect.bottom > viewport.top && rect.top < viewport.bottom
			);
	}

	function leaveMode(node: HTMLElement) {
		node.inert = true;
		node.style.position = 'absolute';
		node.style.inset = '0 0 auto';
		return fade(node, { duration: prefersReducedMotion.current ? 150 : duration * 0.3 });
	}

	$effect.pre(() => {
		const root = container;
		const mode = viewMode;
		const reduced = prefersReducedMotion.current;
		if (reduced) stopMotion();
		if (!root) return;
		const previous = previousMode;
		previousMode = mode;
		if (previous === undefined || previous === mode) return;
		const oldList = root.querySelector<HTMLElement>('[data-footprint-mode]:not([inert])');
		const viewport = (
			root.closest('.drawer-panel, .overflow-y-auto') ?? root
		).getBoundingClientRect();
		const scope = new DOMRect(
			viewport.x,
			Math.max(0, viewport.top),
			viewport.width,
			Math.max(0, Math.min(window.innerHeight, viewport.bottom) - Math.max(0, viewport.top))
		);
		const oldRows = untrack(() => {
			const rows = new SvelteMap<string, { node: HTMLElement; rect: DOMRect }>();
			for (const row of visibleRows(oldList, scope)) {
				const id = row.node.dataset.id;
				if (id && cityIds.has(id) && !rows.has(id)) rows.set(id, row);
			}
			return rows;
		});
		duration = document.activeElement?.matches(':focus-visible')
			? 180
			: matchMedia('(width < 768px)').matches
				? 420
				: 280;
		const revision = ++animationRevision;
		stopMotion();
		void tick().then(() => {
			if (revision !== animationRevision || !root.isConnected) return;
			const nextList = root.querySelector<HTMLElement>('[data-footprint-mode]:not([inert])');
			for (const { node, rect } of visibleRows(nextList, scope)) {
				if (!node.animate) continue;
				const id = node.dataset.id;
				const from = id && !reduced ? oldRows.get(id) : undefined;
				if (from && id) {
					oldRows.delete(id);
					if (from.node !== node) from.node.style.visibility = 'hidden';
				}
				const direction = mode === 'city' ? 1 : -1;
				const currentReduced = prefersReducedMotion.current;
				const frames = currentReduced
					? [{ opacity: 0 }, { opacity: 1 }]
					: from
						? [
								{
									transform: `translate(${from.rect.left - rect.left}px,${from.rect.top - rect.top}px)`
								},
								{ transform: 'none' }
							]
						: [
								{ opacity: 0, transform: `translateX(${direction * 8}px)` },
								{ opacity: 0, offset: 0.5 },
								{ opacity: 1, transform: 'none' }
							];
				animations.push(
					node.animate(frames, { duration: currentReduced ? 150 : duration, easing: 'ease-in-out' })
				);
			}
		});
	});
</script>

<svelte:window onresize={stopMotion} />

<div bind:this={container} class="relative flex flex-col gap-0.5">
	{#key viewMode}
		<div data-footprint-mode={viewMode} data-sidebar-tree-list out:leaveMode>
			{#each treeItems as item (item.id)}
				<SidebarTree {item} />
			{/each}
		</div>
	{/key}
</div>
