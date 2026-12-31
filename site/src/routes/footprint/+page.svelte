<script lang="ts">
	/**
	 * 足迹页面 (Footprint Page)
	 *
	 * 该页面展示站长曾到访过的城市和地点。
	 * 核心功能：
	 * 1. 地图可视化：使用高德地图 (AMap) 展示足迹点。
	 * 2. 侧边栏列表：在侧边栏展示地点列表，支持按时间或城市筛选。
	 * 3. 交互联动：点击列表项定位地图，点击地图标记高亮列表项。
	 * 4. 响应式布局：适配桌面端和移动端视图。
	 */
	import { onMount, onDestroy } from 'svelte';
	import { page } from '$app/state';
	import { browser } from '$app/environment';
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import TravelTimeline from '$lib/components/footprint/TravelTimeline.svelte';
	import AMap from '$lib/components/footprint/map/AMap.svelte';
	import FootprintList from '$lib/components/footprint/FootprintList.svelte';
	import FootprintActions from '$lib/components/footprint/FootprintActions.svelte';
	import MapCopyright from '$lib/components/footprint/map/MapCopyright.svelte';
	import { sidebarState, layoutState, headerState } from '$lib/stores/app.svelte';
	import { loadFootprints, type FootprintData, type BasePlace } from '$lib/utils/domain/footprints';
	import LoadingState from '$lib/components/ui/feedback/LoadingState.svelte';
	import StatusState from '$lib/components/ui/feedback/StatusState.svelte';
	import { t, locale } from '$lib/i18n/store';
	import type { CopyrightData } from '$lib/components/footprint/map/types';
	import { fade } from 'svelte/transition';
	import Calendar from 'lucide-svelte/icons/calendar';
	import MapPin from 'lucide-svelte/icons/map-pin';
	import MapPinned from 'lucide-svelte/icons/map-pinned';
	import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { publicConfig } from '$lib/config/public';

	// ==========================================
	// 状态定义
	// ==========================================
	let footprintData = $state<FootprintData | null>(null);
	// 派生扁平列表用于地图 markers (过滤掉没有坐标的点)
	let places = $derived(
		(footprintData?.all ?? []).filter(
			(p) => !!p.position
		) as unknown as import('$lib/components/footprint/map/types').MarkerConfig[]
	);

	let loading = $state(true);
	let mapLoaded = $state(false);
	let timeline = $state(false);
	let focus = $derived(browser ? (page.url.searchParams.get('trip') ?? '') : '');
	let mapError = $state<'configuration_error' | 'load_error' | ''>('');
	let showTimeline = $derived(!!mapError || timeline || (!!focus && !!footprintData?.trips.length));
	function setFocus(id: string) {
		const url = new URL(page.url);
		if (id) url.searchParams.set('trip', id);
		else url.searchParams.delete('trip');
		replaceState(resolve(('/footprint/' + url.search + url.hash) as '/footprint/'), page.state);
		timeline = true;
		selectedPlace = null;
	}
	let error = $state('');

	// 地图视图状态
	let mapCenter = $state<[number, number]>([105, 35]); // 默认中国中心
	let mapZoom = $state(4); // 默认全国视图
	let selectedPlace = $state<BasePlace | null>(null);
	let mapCopyrightData = $state<CopyrightData | null>(null);

	// 高德浏览器凭据属于公开配置，必须设置域名白名单和最小权限。
	let amapKey = publicConfig.services.amap.browserKey ?? '';
	let amapSecurityCode = publicConfig.services.amap.securityCode ?? '';

	// 清理 ID
	let sidebarListId = $state('');
	let headerActionId = '';

	// ==========================================
	// 生命周期
	// ==========================================
	let disposed = false;
	onMount(async () => {
		try {
			// 加载足迹数据
			footprintData = await loadFootprints();
		} catch (e) {
			console.error('加载足迹数据失败', e);
			error = $t('footprint.load_error');
		} finally {
			loading = false;
		}

		// 初始化 UI 状态
		if (!disposed) setupLayout();
	});

	// 自动管理侧边栏版权信息的注入与清理
	$effect(() => {
		if (!mapError && mapCopyrightData && sidebarState.phone === false && !sidebarState.rail) {
			const id = sidebarState.setExtraInfo(MapCopyright, { ...mapCopyrightData }, 'map');
			return () => {
				sidebarState.clearExtraInfo(id);
			};
		}
	});

	onDestroy(() => {
		disposed = true;
		// 清理 UI 状态
		if (sidebarListId) sidebarState.clearList(sidebarListId);
		if (headerActionId) headerState.clearRight(headerActionId);
		layoutState.setTransparent(false);
	});

	// ==========================================
	// 逻辑处理
	// ==========================================

	/**
	 * 设置初始布局状态
	 * 包括注入侧边栏、Header 操作按钮，设置透明背景等
	 */
	const MODES = [
		{ id: 'year', label: 'footprint.year', icon: Calendar },
		{ id: 'city', label: 'footprint.city', icon: MapPin }
	];

	function setupLayout() {
		if (footprintData?.indices) {
			sidebarListId = sidebarState.setList(
				FootprintList,
				{
					indices: footprintData.indices,
					onSelect: (place: BasePlace) => handleSelect(place)
				},
				'footprint.list_title',
				MODES
			);
		}

		layoutState.setTransparent(true);
		headerActionId = headerState.setRight(FootprintActions);
	}

	/**
	 * 处理地点选择事件
	 * @param place 被选中的地点
	 */
	function handleSelect(place: BasePlace) {
		if (place.position) {
			if (focus) setFocus('');
			timeline = false;
			// 更新地图中心和选中状态
			mapCenter = place.position;
			selectedPlace = place;

			// 根据类型自动调整缩放层级
			// 城市视图较远 (10)，具体景点较近 (14)
			const isCity = 'type' in place && place.type === 'city';
			mapZoom = isCity ? 10 : 14;

			// 移动端选择后自动关闭侧边栏抽屉，提升体验
			sidebarState.dismissList();
		}
	}

	/** 关闭地点详情并恢复全国足迹概览。 */
	function handleResetMap() {
		selectedPlace = null;
		mapCenter = [105, 35];
		mapZoom = 4;
	}

	// 监听 selectedPlace 变化，更新 Sidebar 高亮状态
	$effect(() => {
		// 显式读取依赖，确保 Svelte 追踪 selectedPlace.id 的变化
		// 这是一个防止“海森堡Bug”的防御性编程模式
		const currentId = selectedPlace?.id;
		// void sidebarListId; // 也可以显式读取其他依赖

		if (sidebarListId && sidebarState.currentListId === sidebarListId) {
			// 使用显式 setter 更新状态
			sidebarState.setActiveId(currentId);

			sidebarState.updateList(sidebarListId, {
				indices: footprintData?.indices,
				onSelect: (place: BasePlace) => handleSelect(place),
				// 为了双重保险，我们也将 activeId 放回 updateList 中
				activeId: currentId
			});
		}
	});
</script>

<div class="pointer-events-none relative h-full w-full">
	{#if error}
		<div class="flex h-full w-full items-center justify-center">
			<LoadingState {error} />
		</div>
	{:else}
		<!-- 
            地图背景容器
            使用 fixed 定位覆盖全屏，z-index 较低以作为背景。
            pointer-events-auto 确保地图可交互。
            地图完整铺满视口，不使用任何 mask、背景色或替代性渐变遮罩。
        -->
		<div
			inert={showTimeline}
			class:invisible={!!mapError || loading || !mapLoaded}
			class="map-viewport pointer-events-auto fixed inset-0 z-0 bg-transparent transition-opacity duration-500"
		>
			<AMap
				apiKey={amapKey}
				securityCode={amapSecurityCode}
				markers={places}
				center={mapCenter}
				zoom={mapZoom}
				zooms={[4, 20]}
				selectedPlace={selectedPlace as unknown as import('$lib/components/footprint/map/types').MarkerConfig}
				onMarkerClick={(place) => {
					handleSelect(place as unknown as BasePlace);
					sidebarState.setViewMode('city');
				}}
				onInfoWindowClose={handleResetMap}
				onCopyrightLoad={(data) => {
					mapCopyrightData = data;
				}}
				onMapError={(reason) => {
					mapError = reason;
				}}
				onMapLoad={() => {
					// 仅当数据也加载完成时，才认为整体加载完成
					// 但 actually we just set mapLoaded = true, the derived state or template check handles the rest
					mapError = '';
					mapLoaded = true;
				}}
			/>
		</div>

		{#if !loading && footprintData && (mapLoaded || mapError || showTimeline)}
			{#if !mapError && (footprintData.trips.length || selectedPlace?.visits?.length || showTimeline)}
				<div class="z-controls pointer-events-auto absolute end-5 top-3">
					<LiquidGlass
						tag="button"
						variant="control"
						contentLayout="center"
						class="rounded-full !px-4 !py-2 text-sm text-foreground"
						onclick={() => {
							const wasOpen = showTimeline;
							if (focus) setFocus('');
							timeline = !wasOpen;
						}}
					>
						<Crossfade inline key={$locale}
							>{$t(showTimeline ? 'footprint.backToMap' : 'footprint.trips')}</Crossfade
						>
					</LiquidGlass>
				</div>
			{/if}
			{#if showTimeline}
				<TravelTimeline
					data={footprintData}
					{focus}
					selected={focus ? null : selectedPlace}
					offline={!!mapError}
					onSelect={handleSelect}
					onFocus={setFocus}
				/>
			{/if}
		{/if}
		{#if mapLoaded && !loading && !showTimeline}
			<!-- 概览/重置按钮：移动端统一依据固定 Dock 净空定位，
			     水平居中于整个视口；桌面端保持原位置与侧栏宽度补偿 -->
			<div
				class="z-controls pointer-events-auto fixed bottom-[var(--mobile-dock-clearance)] left-1/2 max-w-[calc(100vw-24px)] -translate-x-1/2 md:bottom-6 md:left-[calc(50%+var(--layout-sidebar-width)/2)] rtl:md:left-[calc(50%-var(--layout-sidebar-width)/2)]"
			>
				<LiquidGlass
					tag="button"
					variant="control"
					contentLayout="center"
					class="inline-flex !w-auto max-w-full items-center rounded-full !p-0 text-foreground shadow-xl"
					onclick={handleResetMap}
					title={$t('footprint.map.reset_view')}
				>
					<span class="flex h-11 max-w-full items-center gap-2 px-3.5">
						<MapPinned size={17} class="shrink-0 text-[var(--theme-color)]" />
						<Crossfade
							animateWidth
							duration={240}
							key={`${$locale}-${selectedPlace?.id ?? 'overview'}`}
							inline
							class="inline-grid min-w-0"
						>
							<span class="block truncate text-sm font-semibold">
								{selectedPlace?.title ??
									$t('footprint.map.location_count', { count: String(places.length) })}
							</span>
						</Crossfade>
						<RotateCcw size={14} class="shrink-0 text-muted-foreground" />
					</span>
				</LiquidGlass>
			</div>
		{/if}

		<!-- 地图署名仅在一处完整展示，避免固定 Dock 的单行裁切。 -->
		{#if mapCopyrightData && !mapError && (sidebarState.phone || sidebarState.rail)}
			<div
				class="z-controls pointer-events-auto fixed start-3 bottom-[calc(var(--mobile-dock-clearance)+52px)] max-w-[70vw] md:start-[calc(var(--layout-sidebar-width)+12px)] md:bottom-1"
			>
				<MapCopyright {...mapCopyrightData} />
			</div>
		{/if}

		{#if mapError && !showTimeline}
			<div class="viewport-loader pointer-events-auto fixed inset-0">
				<div class="relative h-full bg-background">
					<StatusState
						icon={MapPinned}
						title={$t('footprint.map.load_error')}
						description={$t(`footprint.map.${mapError}_hint`)}
						transitionKey={`${$locale}-${mapError}`}
					/>
				</div>
			</div>
		{:else if !showTimeline && (loading || !mapLoaded)}
			<div
				class="viewport-loader fixed inset-0 z-50 flex items-center justify-center"
				transition:fade={{ duration: 300 }}
			>
				<LoadingState loading variant="fullscreen" />
			</div>
		{/if}
	{/if}
</div>
