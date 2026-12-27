<script lang="ts">
	import { pageScroller } from '$lib/utils/effect/pageScroll';
	/**
	 * 相册网格组件
	 *
	 * 展示照片网格，按月份分组，支持点击放大预览。
	 * 使用 justified gallery 布局：每行根据照片比例自适应高度，铺满整行。
	 */
	import type { YearGroup, Photo } from '$lib/types/album';
	import LazyImage from '$lib/components/ui/display/LazyImage.svelte';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import StatusState from '$lib/components/ui/feedback/StatusState.svelte';
	import BrandIcon from './BrandIcon.svelte';
	import { locale, t } from '$lib/i18n/store';
	import SearchX from 'lucide-svelte/icons/search-x';
	import { getMonthLabel } from '$lib/utils/datetime/date';
	import { Temporal } from '$lib/utils/datetime/temporal';
	import { formatCompactAlbumDateTime } from '$lib/utils/domain/album';
	import {
		formatDeviceName,
		formatAperture,
		formatFocalLength,
		formatExposureTime,
		formatDMS
	} from '$lib/utils/domain/exif';
	import { publicContentPaths } from '$lib/config/public';
	import { tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';

	interface Props {
		yearGroups: YearGroup[];
		onPhotoClick?: (
			photo: Photo,
			index: number,
			trigger: HTMLButtonElement,
			keyboard: boolean
		) => void;
	}

	let { yearGroups, onPhotoClick }: Props = $props();

	function getGlobalIndex(yearIdx: number, monthIdx: number, photoIdx: number): number {
		let index = 0;
		for (let yi = 0; yi < yearIdx; yi++) {
			for (const month of yearGroups[yi].months) {
				index += month.photos.length;
			}
		}
		for (let mi = 0; mi < monthIdx; mi++) {
			index += yearGroups[yearIdx].months[mi].photos.length;
		}
		return index + photoIdx;
	}

	/** 根据 locale 生成月份标题 */
	function getMonthLabelLocal(year: number, month: number): string {
		return getMonthLabel(year, month, $locale);
	}

	function handlePhotoClick(
		event: MouseEvent,
		photo: Photo,
		yearIdx: number,
		monthIdx: number,
		photoIdx: number
	) {
		const globalIndex = getGlobalIndex(yearIdx, monthIdx, photoIdx);
		onPhotoClick?.(
			photo,
			globalIndex,
			event.currentTarget as HTMLButtonElement,
			event.detail === 0
		);
	}

	function getThumbnailSrc(photo: Photo): string {
		const smallest = photo.variants?.[0];
		return smallest
			? `${publicContentPaths.albumMedia}/thumbnails/${smallest.path}`
			: `${publicContentPaths.albumMedia}/photos/${photo.path}`;
	}

	function getThumbnailSrcset(photo: Photo): string | undefined {
		if (!photo.variants?.length) return undefined;
		return photo.variants
			.map(
				(variant) => `${publicContentPaths.albumMedia}/thumbnails/${variant.path} ${variant.width}w`
			)
			.join(', ');
	}

	const localZone = Temporal.Now.timeZoneId();
	let containerWidth = $state(0);
	const GAP = 8;
	const TARGET_HEIGHT = 260;
	const MAX_HEIGHT = 400;

	interface Row {
		photos: Photo[];
		height: number;
	}

	function getRows(photos: Photo[], width: number): Row[] {
		if (!width || photos.length === 0) return [];
		const rows: Row[] = [];
		let currentPhotos: Photo[] = [];
		let currentRatioSum = 0;

		for (const photo of photos) {
			const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;
			const nextSum = currentRatioSum + ratio;
			const nextN = currentPhotos.length + 1;
			const rowHeight = (width - (nextN - 1) * GAP) / nextSum;

			if (currentPhotos.length > 0 && rowHeight < TARGET_HEIGHT * 0.5) {
				const n = currentPhotos.length;
				const h = (width - (n - 1) * GAP) / currentRatioSum;
				rows.push({ photos: currentPhotos, height: Math.min(h, MAX_HEIGHT) });
				currentPhotos = [photo];
				currentRatioSum = ratio;
			} else {
				currentPhotos.push(photo);
				currentRatioSum = nextSum;
			}
		}

		if (currentPhotos.length > 0) {
			const n = currentPhotos.length;
			const h = (width - (n - 1) * GAP) / currentRatioSum;
			rows.push({ photos: currentPhotos, height: Math.min(h, MAX_HEIGHT) });
		}

		return rows;
	}

	function getPhotoWidth(photo: Photo, rowHeight: number): number {
		const ratio = photo.width && photo.height ? photo.width / photo.height : 4 / 3;
		return ratio * rowHeight;
	}

	function getMonthLayout(photos: Photo[], width: number) {
		let top = 0;
		const rows = getRows(photos, width);
		const cells = rows.flatMap((row, index) => {
			let left = 0;
			const cells = row.photos.map((photo) => {
				const width = getPhotoWidth(photo, row.height);
				const cell = { photo, row: index, left, top, width, height: row.height };
				left += width + GAP;
				return cell;
			});
			top += row.height + GAP;
			return cells;
		});
		return { cells, height: Math.max(0, top - GAP) };
	}

	type PhotoFrame = { box: DOMRect; row: string };
	type FilterMotion = {
		duration: number;
		reduced: boolean;
		photos: Map<string, PhotoFrame>;
		months: Map<HTMLElement, DOMRect>;
	};

	let grid: HTMLDivElement;
	let filterMotion: FilterMotion | undefined;
	const moving = new SvelteMap<HTMLElement, Animation>();

	function visiblePhotos() {
		const viewport = grid?.closest('.main-content')?.getBoundingClientRect();
		const photos = new SvelteMap<string, PhotoFrame & { node: HTMLElement }>();
		if (!viewport) return photos;
		const top = Math.max(0, viewport.top);
		const bottom = Math.min(window.innerHeight, viewport.bottom);
		for (const month of grid.querySelectorAll('section')) {
			const bounds = month.getBoundingClientRect();
			if (bounds.bottom <= top || bounds.top >= bottom) continue;
			for (const node of month.querySelectorAll<HTMLElement>('[data-album-cell]')) {
				const box = node.getBoundingClientRect();
				if (box.width === 0 || box.bottom <= top || box.top >= bottom) continue;
				const key = node.dataset.albumCell!;
				const leaving = node.inert || node.closest('section[inert]');
				if (leaving && photos.has(key)) continue;
				photos.set(key, { node, box, row: node.dataset.albumRow! });
			}
		}
		return photos;
	}

	function stopMoving() {
		untrack(() => {
			for (const [node, animation] of moving) {
				delete node.dataset.albumMoving;
				animation.cancel();
			}
			moving.clear();
		});
	}

	function enterPhoto(node: HTMLElement) {
		node.inert = false;
		const motion = filterMotion;
		if (!motion || motion.photos.has(node.dataset.albumCell!)) return { duration: 0 };
		const viewport = grid.closest('.main-content')?.getBoundingClientRect();
		const box = node.getBoundingClientRect();
		if (!viewport || box.bottom <= viewport.top || box.top >= viewport.bottom)
			return { duration: 0 };
		return fade(node, {
			delay: motion.reduced ? 0 : motion.duration / 2,
			duration: motion.reduced ? 150 : motion.duration / 2
		});
	}

	function exitPhoto(node: HTMLElement) {
		const motion = filterMotion;
		if (!motion?.photos.has(node.dataset.albumCell!)) return { duration: 0 };
		node.inert = true;
		return fade(node, { duration: motion.reduced ? 150 : motion.duration * 0.3 });
	}

	function enterMonth(node: HTMLElement) {
		if (node.inert) {
			node.inert = false;
			for (const property of ['position', 'left', 'top', 'width']) {
				node.style.removeProperty(property);
			}
		}
		return { duration: 0 };
	}

	function exitMonth(node: HTMLElement) {
		const motion = filterMotion;
		if (!motion) return { duration: 0 };
		const previous = motion.months.get(node);
		if (!previous) return { duration: 0 };
		const bounds = grid.getBoundingClientRect();
		node.inert = true;
		node.style.position = 'absolute';
		node.style.left = `${previous.left - bounds.left}px`;
		node.style.top = `${previous.top - bounds.top}px`;
		node.style.width = `${previous.width}px`;
		return fade(node, { duration: motion.reduced ? 150 : motion.duration * 0.3 });
	}

	/** Measures only an explicit filter action, with the same layout used before and after. */
	export function changeFilter(update: () => void, keyboard: boolean) {
		const reduced = prefersReducedMotion.current;
		const duration = reduced
			? 150
			: keyboard
				? 160
				: matchMedia('(width < 768px)').matches
					? 300
					: 200;
		const photos = visiblePhotos();
		const months = new SvelteMap<HTMLElement, DOMRect>();
		for (const { node } of photos.values()) {
			const section = node.closest('section');
			if (section && !months.has(section)) months.set(section, section.getBoundingClientRect());
		}
		const motion = { duration, reduced, photos, months };
		const width = containerWidth;
		const scrollRegion = pageScroller();
		const scrollTop = scrollRegion?.scrollTop ?? 0;
		filterMotion = motion;
		stopMoving();
		update();

		void tick().then(() => {
			if (filterMotion !== motion || !grid?.isConnected) return;
			filterMotion = undefined;
			const viewport = (scrollRegion ?? grid).getBoundingClientRect();
			const scrollDelta = (scrollRegion?.scrollTop ?? 0) - scrollTop;
			if (prefersReducedMotion.current || reduced || width !== containerWidth) return;
			for (const [key, { node, box, row }] of visiblePhotos()) {
				const origin = photos.get(key);
				if (!origin || node.inert || node.closest('section[inert]') || !node.animate) continue;
				const x = origin.box.left - box.left;
				const y = origin.box.top - box.top - scrollDelta;
				const scaleX = origin.box.width / box.width;
				const scaleY = origin.box.height / box.height;
				if (
					Math.abs(x) < 0.5 &&
					Math.abs(y) < 0.5 &&
					Math.abs(scaleX - 1) < 0.005 &&
					Math.abs(scaleY - 1) < 0.005
				)
					continue;
				const frames: Keyframe[] = [
					{ transform: `translate(${x}px,${y}px) scale(${scaleX},${scaleY})` }
				];
				if (origin.row !== row && Math.abs(y) >= 0.5) {
					frames.push(
						{
							transform: `translate(${viewport.right - box.left}px,${y}px) scale(${scaleX},${scaleY})`,
							offset: 0.5
						},
						{ transform: `translateX(${viewport.left - box.right}px)`, offset: 0.5 }
					);
				}
				frames.push({ transform: 'none' });
				// The photo button retains its own transform for the existing LiquidGlass tilt.
				node.dataset.albumMoving = '';
				const animation = node.animate(frames, { duration, easing: 'ease-in-out' });
				moving.set(node, animation);
				const finish = () => {
					if (moving.get(node) !== animation) return;
					delete node.dataset.albumMoving;
					moving.delete(node);
				};
				void animation.finished.then(finish, finish);
			}
		});
	}

	$effect(() => {
		void containerWidth;
		stopMoving();
	});

	$effect(() => {
		if (prefersReducedMotion.current) stopMoving();
	});
</script>

<svelte:window onresize={stopMoving} />

<div bind:this={grid} class="relative flex flex-col gap-8">
	{#if yearGroups.length === 0}
		<StatusState
			icon={SearchX}
			code={0}
			title={$t('album.no_filter_results')}
			description={$t('album.no_filter_results_hint')}
			transitionKey={$locale}
			detailLabel={$t('album.filter_status')}
			detailValue={$t('album.photo_count', { count: '0' })}
			layout="viewport"
		/>
	{:else}
		{#each yearGroups as yearGroup, yearIdx (yearGroup.year)}
			{#each yearGroup.months as month, monthIdx (month.month)}
				{@const monthId = `${month.year}-${String(month.month).padStart(2, '0')}`}
				{@const layout = getMonthLayout(month.photos, containerWidth)}
				<section
					id="month-{monthId}"
					class="min-w-0 scroll-mt-20"
					in:enterMonth|global
					out:exitMonth|global
				>
					<h2 class="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground">
						<span>{getMonthLabelLocal(month.year, month.month)}</span>
						<span class="text-sm font-normal text-muted-foreground">
							{month.photos.length === 1
								? $t('album.photo_count_one')
								: $t('album.photo_count', { count: String(month.photos.length) })}
						</span>
					</h2>

					<div
						class="relative"
						style:height={`${layout.height}px`}
						bind:clientWidth={containerWidth}
					>
						{#each layout.cells as cell, origIdx (cell.photo.path)}
							{@const photo = cell.photo}
							<div
								class="absolute origin-top-left"
								style:left={`${cell.left}px`}
								style:top={`${cell.top}px`}
								style:width={`${cell.width}px`}
								style:height={`${cell.height}px`}
								data-album-cell={photo.path}
								data-album-row={`${monthId}:${cell.row}`}
								in:enterPhoto|global
								out:exitPhoto|global
							>
								<LiquidGlass
									tag="button"
									contentCorners
									opaque={true}
									tilt
									flat
									showLighting={false}
									showGloss={false}
									class="shrink-0 cursor-pointer !p-0"
									style="width: {cell.width}px; height: {cell.height}px;"
									data-album-photo={photo.path}
									onclick={(event: MouseEvent) =>
										handlePhotoClick(event, photo, yearIdx, monthIdx, origIdx)}
								>
									<LazyImage
										src={getThumbnailSrc(photo)}
										srcset={getThumbnailSrcset(photo)}
										sizes={Math.max(1, Math.ceil(cell.width)) + 'px'}
										intrinsic={photo.width && photo.height
											? { width: photo.width, height: photo.height }
											: undefined}
										loading={yearIdx === 0 && monthIdx === 0 && cell.row === 0 ? 'eager' : 'lazy'}
										fetchpriority={yearIdx === 0 && monthIdx === 0 && origIdx === 0
											? 'high'
											: 'auto'}
										alt={photo.alt || photo.title || photo.description || photo.filename}
										fit="cover"
										fill
										class="h-full w-full"
									/>

									<!-- 悬浮信息层：button 内部只能使用 phrasing content，统一使用 span -->
									<span
										class="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
									>
										<span class="flex flex-col items-start p-3">
											<!-- 设备名称 -->
											{#if photo.model || photo.make}
												<span class="truncate text-xs font-medium text-white/90">
													{formatDeviceName(photo.make, photo.model)}
												</span>
											{/if}

											<!-- 设备 logo -->
											{#if photo.model || photo.make}
												<span class="mt-0.5 flex items-center gap-1 text-white">
													<BrandIcon make={photo.make} model={photo.model} size="size-3.5" />
												</span>
											{/if}

											<!-- 拍摄参数 -->
											<span
												class="mt-1 flex items-center gap-2 font-mono text-[11px] text-white/90"
											>
												{#if photo.focalLengthIn35mm}
													<span>{formatFocalLength(photo.focalLengthIn35mm)}</span>
												{/if}
												{#if photo.aperture}
													<span>ƒ/{formatAperture(photo.aperture).slice(2)}</span>
												{/if}
												{#if photo.exposureTime}
													<span>{formatExposureTime(photo.exposureTime)}</span>
												{/if}
												{#if photo.iso}
													<span>ISO {photo.iso}</span>
												{/if}
											</span>

											<!-- 经纬度 -->
											{#if photo.gps}
												<span class="mt-1 font-mono text-[11px] text-white/90">
													{formatDMS(photo.gps.latitude, true)}
													{formatDMS(photo.gps.longitude, false)}
												</span>
											{/if}

											<!-- 日期时间 -->
											<span class="mt-1 font-mono text-[11px] text-white/90">
												{formatCompactAlbumDateTime(photo.date, localZone)}
											</span>
										</span>
									</span>
								</LiquidGlass>
							</div>
						{/each}
					</div>
				</section>
			{/each}
		{/each}
	{/if}
</div>

<style>
	[data-album-cell]:not([data-album-moving]) {
		content-visibility: auto;
	}

	:global([data-album-moving]) {
		z-index: 1;
	}
</style>
