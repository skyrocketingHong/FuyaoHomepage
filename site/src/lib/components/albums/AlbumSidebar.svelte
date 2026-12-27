<script lang="ts">
	import { scrollToSection } from '$lib/utils/effect/pageScroll';
	/**
	 * 相册侧边栏组件
	 *
	 * 支持按日期、设备和旅行切换视图，使用 SidebarTree 渲染树形结构。
	 * 日期模式：显示当前年份的月份列表（年份切换在 Header 中）。
	 * 设备模式：显示当前年份的设备列表及月份子项。
	 *
	 * @prop yearGroups - 当前年份的按月分组照片数据
	 * @prop activeMonthId - 当前激活的月份 ID (date 模式)
	 * @prop activeDevice - 当前激活的设备 (device 模式)
	 * @prop activeDeviceMonth - 当前激活的设备月份
	 * @prop onSelectMonth - 选择月份的回调
	 * @prop onSelectDevice - 选择设备的回调
	 */
	import type { YearGroup } from '$lib/types/album';
	import type { SidebarItemType } from '$lib/types/sidebar';
	import SidebarTree from '$lib/components/layout/sidebar/SidebarTree.svelte';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { locale } from '$lib/i18n/store';
	import { getMonthLabel } from '$lib/utils/datetime/date';
	import { albumDevices, type AlbumTrip } from '$lib/utils/domain/album';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { isApple, isXiaomi, hasLeica } from '$lib/utils/domain/exif';
	import SiApple from '@icons-pack/svelte-simple-icons/icons/SiApple';
	import SiXiaomi from '@icons-pack/svelte-simple-icons/icons/SiXiaomi';
	import SiLeica from '@icons-pack/svelte-simple-icons/icons/SiLeica';

	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';

	interface Props {
		yearGroups: YearGroup[];
		trips: AlbumTrip[];
		activeTrip: string;
		onSelectTrip: (trip: AlbumTrip) => void;
		activeMonthId?: string;
		activeDevice?: string;
		activeDeviceMonth?: string;
		onSelectMonth?: (monthId: string) => void;
		onSelectDevice?: (device: string, monthId?: string) => void;
	}

	let {
		yearGroups,
		trips,
		activeTrip,
		onSelectTrip,
		activeMonthId = '',
		activeDevice = '',
		activeDeviceMonth = '',
		onSelectMonth,
		onSelectDevice
	}: Props = $props();

	/** 根据设备型号获取品牌图标（单一主品牌） */
	function getBrandIcon(model: string) {
		if (isApple(model)) return SiApple;
		if (isXiaomi(model)) return SiXiaomi;
		if (hasLeica(undefined, model)) return SiLeica;
		return undefined;
	}

	function getMonthId(year: number, month: number): string {
		return `${year}-${String(month).padStart(2, '0')}`;
	}

	function scrollToMonth(monthId: string) {
		void tick().then(() => {
			const target = document.getElementById(`month-${monthId}`);
			if (target)
				scrollToSection(target, {
					behavior: prefersReducedMotion.current ? 'instant' : 'smooth',
					block: 'start'
				});
		});
	}

	/** 当前年份的设备列表（按模型名分组，按照片数降序） */
	let devices = $derived(albumDevices(yearGroups));

	/** 日期模式：扁平月份列表 */
	let dateTreeItems = $derived.by(() => {
		if (sidebarState.viewMode !== 'date') return [];

		const items: SidebarItemType[] = [];
		for (const yearGroup of yearGroups) {
			for (const month of yearGroup.months) {
				const monthId = getMonthId(month.year, month.month);
				items.push({
					label: getMonthLabel(month.year, month.month, $locale),
					onClick: () =>
						sidebarState.dismissList(() => {
							onSelectMonth?.(monthId);
							scrollToMonth(monthId);
						}),
					isActive: activeMonthId === monthId
				});
			}
		}
		return items;
	});

	/** 设备模式：设备 → 月份子项 */
	let deviceTreeItems = $derived.by(() => {
		if (sidebarState.viewMode !== 'device') return [];

		return devices.map(({ device, count, months }) => {
			const monthItems: SidebarItemType[] = months.map(({ year, month, count }) => {
				const monthId = getMonthId(year, month);
				const deviceMonthId = `${device}:${monthId}`;
				return {
					label: `${getMonthLabel(year, month, $locale)} (${count})`,
					onClick: () =>
						sidebarState.dismissList(() => {
							onSelectDevice?.(device, deviceMonthId);
							scrollToMonth(monthId);
						}),
					isActive: activeDeviceMonth === deviceMonthId
				};
			});

			return {
				label: `${device} (${count})`,
				icon: getBrandIcon(device),
				iconClass: 'size-3.5 flex-none',
				items: monthItems,
				defaultExpanded: true,
				isActive: activeDevice === device && !activeDeviceMonth
			} as SidebarItemType;
		});
	});
</script>

<div class="flex flex-col gap-1">
	<Crossfade key={sidebarState.viewMode}>
		<div class="contents" data-sidebar-tree-list>
			{#if sidebarState.viewMode === 'date'}
				{#each dateTreeItems as item (item.id ?? item.label)}
					<SidebarTree {item} />
				{/each}
			{:else if sidebarState.viewMode === 'trip'}
				{#each trips as trip (trip.id)}
					<SidebarTree
						item={{
							label:
								trip.title[$locale === 'zh-CN' ? 'zh' : 'en'] + ' (' + trip.filenames.length + ')',
							isActive: trip.id === activeTrip,
							onClick: () => sidebarState.dismissList(() => onSelectTrip(trip))
						}}
					/>
				{/each}
			{:else if sidebarState.viewMode === 'device'}
				{#each deviceTreeItems as item (item.id ?? item.label)}
					<SidebarTree {item} />
				{/each}
			{/if}
		</div>
	</Crossfade>
</div>
