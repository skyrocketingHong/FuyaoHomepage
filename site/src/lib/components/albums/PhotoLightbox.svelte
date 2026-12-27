<script lang="ts">
	import { followPage } from '$lib/utils/effect/pageScroll';
	/**
	 * 照片灯箱组件
	 *
	 * 全屏灯箱查看器，支持键盘/触摸导航、EXIF 信息展示、深链接。
	 * 桌面端为两列 Grid (照片 minmax(0,1fr) + 信息 320px)，照片区与信息区共享
	 * 明确的可用高度 (--lightbox-content-height)，信息面板在固定高度内独立滚动。
	 * 移动端为整体纵向滚动：照片区最大 45dvh，信息区自然高度，
	 * 由灯箱内容容器统一负责纵向滚动。
	 *
	 * @prop photos - 当前照片列表
	 * @prop currentIndex - 当前照片索引
	 * @prop onClose - 关闭回调
	 * @prop onNavigate - 切换照片回调
	 */
	import { onDestroy, tick, untrack } from 'svelte';
	import { fade } from 'svelte/transition';
	import type { Photo } from '$lib/types/album';

	import X from 'lucide-svelte/icons/x';
	import ChevronLeft from 'lucide-svelte/icons/chevron-left';
	import ChevronRight from 'lucide-svelte/icons/chevron-right';
	import MapPin from 'lucide-svelte/icons/map-pin';
	import RelatedTrips from '$lib/components/footprint/RelatedTrips.svelte';
	import Aperture from 'lucide-svelte/icons/aperture';
	import Gauge from 'lucide-svelte/icons/gauge';
	import ExternalLink from 'lucide-svelte/icons/external-link';
	import Sun from 'lucide-svelte/icons/sun';
	import Focus from 'lucide-svelte/icons/focus';
	import Droplets from 'lucide-svelte/icons/droplets';
	import Zap from 'lucide-svelte/icons/zap';
	import Frame from 'lucide-svelte/icons/frame';
	import Blend from 'lucide-svelte/icons/blend';
	import Layers from 'lucide-svelte/icons/layers';
	import Mountain from 'lucide-svelte/icons/mountain';
	import Copy from 'lucide-svelte/icons/copy';
	import Check from 'lucide-svelte/icons/check';
	import FadeEdge from '$lib/components/ui/effect/FadeEdge.svelte';
	import Marquee from '$lib/components/ui/display/Marquee.svelte';
	import LazyImage from '$lib/components/ui/display/LazyImage.svelte';
	import { refreshGlassBackground } from '$lib/utils/effect/glassScene';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import LightboxNavButton from './LightboxNavButton.svelte';
	import BrandIcon from './BrandIcon.svelte';
	import { locale, t } from '$lib/i18n/store';
	import { resolve } from '$app/paths';
	import {
		formatAlbumPhotoDateTime,
		getAlbumPhotoPath,
		albumSlideSource
	} from '$lib/utils/domain/album';
	import { publicContentPaths } from '$lib/config/public';
	import { getMapUrl, getMapName } from '$lib/utils/domain/map';
	import {
		formatDeviceName,
		formatAperture,
		formatFocalLength,
		formatExposureTime,
		formatExposureComp,
		formatDMS,
		formatDirection,
		calcPhotoDisplay
	} from '$lib/utils/domain/exif';

	interface Props {
		photos: Photo[];
		currentIndex: number;
		preview?: { path: string; url: string };
		onClose: (velocity?: number, keyboard?: boolean) => void;
		onNavigate?: (index: number) => void;
	}

	let { photos, currentIndex, preview, onClose, onNavigate }: Props = $props();

	let currentPhoto = $derived(photos[currentIndex]);
	let hasPrev = $derived(currentIndex > 0);
	let hasNext = $derived(currentIndex < photos.length - 1);

	function lookupEnumValue(category: string, value: number | string | undefined): string {
		if (value === undefined || value === null) return '';
		const key = `album.${category}_values.${value}`;
		const translated = $t(key);
		return translated !== key ? translated : String(value);
	}

	let keyboardNavigation = false;
	let dialog = $state<HTMLDivElement>();
	const FOCUSABLE = 'button:not([disabled]), a[href]';

	$effect(() => {
		dialog?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
	});

	function goToAdjacent(index: number, event?: Event) {
		event?.stopPropagation();
		if (!onNavigate || index < 0 || index >= photos.length) {
			keyboardNavigation = false;
			return;
		}
		const focused = document.activeElement;
		onNavigate(index);
		void tick().then(() => {
			if (!focused?.isConnected && document.activeElement === document.body) {
				dialog?.querySelector<HTMLElement>('[data-lightbox-nav]')?.focus({ preventScroll: true });
			}
		});
	}

	function goPrev(event?: Event) {
		goToAdjacent(currentIndex - 1, event);
	}

	function goNext(event?: Event) {
		goToAdjacent(currentIndex + 1, event);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!dialog || dialog.inert || e.defaultPrevented) return;
		switch (e.key) {
			case 'Escape':
				onClose(0, true);
				break;
			case 'Tab': {
				const controls = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
				const first = controls[0];
				const last = controls.at(-1);
				if (!first || !last) break;
				const active = document.activeElement;
				if (!controls.includes(active as HTMLElement) || active === (e.shiftKey ? first : last)) {
					e.preventDefault();
					(e.shiftKey ? last : first).focus();
				}
				break;
			}
			case 'ArrowLeft':
			case 'ArrowRight':
				if (e.altKey || e.ctrlKey || e.metaKey) return;
				e.preventDefault();
				keyboardNavigation = true;
				if (e.key === 'ArrowLeft') goPrev();
				else goNext();
				break;
		}
	}

	function stopPropagation(e: Event) {
		e.stopPropagation();
	}

	// --- 视口尺寸 ---
	let windowWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1440);
	let windowHeight = $state(typeof window !== 'undefined' ? window.innerHeight : 900);

	$effect(() => {
		const onResize = () => {
			windowWidth = window.innerWidth;
			windowHeight = window.innerHeight;
		};
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	});

	let isMobile = $derived(windowWidth < 768);

	// --- 布局计算 ---
	const CONTAINER_ASPECT = 4 / 3;
	const INFO_WIDTH = 320;
	const INFO_GAP = 24;
	const SIDE_PADDING = 32;
	const CLOSE_SAFE = 56;

	// 桌面可用尺寸：扣除左右安全边距、信息栏、两列间距与关闭按钮安全区
	let maxPhotoHeight = $derived.by(() => {
		const maxH = windowHeight - SIDE_PADDING;
		const maxW = windowWidth - SIDE_PADDING - INFO_WIDTH - INFO_GAP - CLOSE_SAFE;
		return Math.min(maxH, maxW / CONTAINER_ASPECT);
	});
	let photoContainerWidth = $derived(maxPhotoHeight * CONTAINER_ASPECT);
	let wrapperWidth = $derived(isMobile ? windowWidth : photoContainerWidth + INFO_GAP + INFO_WIDTH);

	function getPhotoDisplay(photo: Photo) {
		const aspect = photo.width && photo.height ? photo.width / photo.height : CONTAINER_ASPECT;
		const width = isMobile ? windowWidth - SIDE_PADDING : photoContainerWidth;
		const height = isMobile ? width / CONTAINER_ASPECT : maxPhotoHeight;
		return calcPhotoDisplay(aspect, width, height, CONTAINER_ASPECT);
	}

	const PHOTO_EASING = 'cubic-bezier(.32,.72,0,1)';
	let track = $state<HTMLDivElement>();
	let infoMotion = $state<HTMLDivElement>();
	let trackWidth = $state(0);
	let reducedMotion = $state(
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
	let moving = $state(false);
	let motionOrigin = $state(untrack(() => currentIndex));
	let trackAnimation: Animation | undefined;
	let detailAnimation: Animation | undefined;
	let dismissAnimation: Animation | undefined;
	let lastIndex = untrack(() => currentIndex);
	let lastWidth = 0;
	let releaseVelocity = 0;
	let suppressClick = false;
	let photoViewport = $state<HTMLDivElement>();

	interface Swipe {
		pointerId: number;
		x: number;
		y: number;
		lastX: number;
		lastY: number;
		time: number;
		velocity: number;
		origin: number;
		frame: HTMLElement | null;
		scale: number;
		axis?: 'x' | 'y';
		verticalOffset: number;
		verticalStart: number;
		verticalLimit: number;
	}

	let swipe: Swipe | undefined;
	let loadedPreviewPath = $state('');
	const slides = $derived.by(() => {
		const origin = Math.abs(motionOrigin - currentIndex) <= 2 ? motionOrigin : currentIndex;
		const start = Math.max(0, Math.min(origin, currentIndex) - 1);
		const end = Math.min(photos.length, Math.max(origin, currentIndex) + 2);
		return photos.slice(start, end).map((photo, offset) => ({ photo, index: start + offset }));
	});

	$effect(() => {
		if (loadedPreviewPath && !slides.some(({ photo }) => photo.path === loadedPreviewPath)) {
			loadedPreviewPath = '';
		}
	});

	$effect(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => {
			reducedMotion = media.matches;
			if (!reducedMotion) return;
			dismissAnimation?.cancel();
			swipe?.frame?.style.removeProperty('transform');
			swipe?.frame?.style.removeProperty('scale');
		};
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	});

	function translate(x: number) {
		return `translate3d(${x}px,0,0)`;
	}

	function readOffset(element: HTMLElement, fallback: number) {
		return trackAnimation || element.style.transform
			? new DOMMatrixReadOnly(getComputedStyle(element).transform).m41
			: fallback;
	}

	function settleTrack(from: number, to: number, duration: number, velocity = 0) {
		const element = track;
		if (!element) return;
		trackAnimation?.cancel();
		trackAnimation = undefined;
		element.style.removeProperty('transform');

		if (!duration || Math.abs(from - to) < 0.5 || !element.animate) {
			moving = false;
			motionOrigin = currentIndex;
			return;
		}

		moving = true;
		// WAAPI 曲线的起始斜率承接释放速度，方向相反时用默认阻尼。
		const slope = (velocity * duration) / (to - from);
		const easing = slope > 0 ? `cubic-bezier(.32,${Math.min(1, slope * 0.32)},0,1)` : PHOTO_EASING;
		const animation = element.animate(
			[{ transform: translate(from) }, { transform: translate(to) }],
			{ duration, easing, fill: 'both' }
		);
		trackAnimation = animation;
		animation.onfinish = () => {
			if (trackAnimation !== animation) return;
			trackAnimation = undefined;
			animation.cancel();
			moving = false;
			refreshGlassBackground();
			motionOrigin = currentIndex;
		};
	}

	$effect(() => {
		const element = track;
		const index = currentIndex;
		const width = trackWidth;
		const reduced = reducedMotion;
		const mobile = isMobile;
		if (!element || !width) return;

		untrack(() => {
			const changed = index !== lastIndex;
			const keyboard = keyboardNavigation;
			keyboardNavigation = false;
			const from = readOffset(element, -lastIndex * width);
			const velocity = releaseVelocity;
			releaseVelocity = 0;
			const fromIndex = Math.max(0, Math.min(photos.length - 1, Math.round(-from / width)));
			const continuous = width === lastWidth && Math.abs(fromIndex - index) <= 2;
			lastIndex = index;
			lastWidth = width;

			if (swipe) {
				swipe.frame?.style.removeProperty('scale');
				swipe.frame?.style.removeProperty('transform');
				swipe = undefined;
			}

			const duration = keyboard ? 160 : mobile ? 300 : 200;
			motionOrigin = continuous && !reduced ? fromIndex : index;
			settleTrack(from, -index * width, changed && continuous && !reduced ? duration : 0, velocity);
			detailAnimation?.cancel();
			if (changed) {
				const photoFrame = element.querySelector<HTMLElement>('[data-current-photo]');
				if (reduced) photoFrame?.animate?.([{ opacity: 0 }, { opacity: 1 }], 150);
				detailAnimation = infoMotion?.animate?.(
					[{ opacity: 0 }, { opacity: 0, offset: reduced ? 0 : 0.5 }, { opacity: 1 }],
					{ duration: reduced ? 150 : duration, easing: 'linear' }
				);
			}
		});
	});

	function handlePointerDown(event: PointerEvent) {
		suppressClick = false;
		if (event.pointerType !== 'touch' || !event.isPrimary) return;
		if ((event.target as Element).closest('button')) return;
		swipe = {
			pointerId: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			lastX: event.clientX,
			lastY: event.clientY,
			time: event.timeStamp,
			velocity: 0,
			origin: 0,
			frame: null,
			scale: 1,
			verticalOffset: 0,
			verticalStart: 0,
			verticalLimit: 0
		};
	}

	function handlePointerMove(event: PointerEvent) {
		const active = swipe;
		const element = track;
		if (!active || active.pointerId !== event.pointerId || !element) return;
		const dx = event.clientX - active.x;
		const dy = event.clientY - active.y;
		if (!active.axis) {
			if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
			if (Math.abs(dy) > Math.abs(dx) && (dy < 0 || !isMobile || window.scrollY > 0)) return;
			active.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
			suppressClick = true;
			photoViewport?.setPointerCapture(event.pointerId);
			active.origin = readOffset(element, -currentIndex * trackWidth);
			active.frame = element.querySelector<HTMLElement>('[data-current-photo]');
			if (active.axis === 'y' && active.frame) {
				if (dismissAnimation?.playState === 'running') {
					const transform = getComputedStyle(active.frame).transform;
					active.verticalStart = transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).f;
					dismissAnimation.cancel();
				}
				const bounds = active.frame.getBoundingClientRect();
				const viewport = window.visualViewport;
				const bottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
				active.verticalLimit = Math.max(0, bottom - bounds.bottom + bounds.height * 0.09 - 16);
			}
			if (!reducedMotion) {
				element.style.transform = translate(active.origin);
				trackAnimation?.cancel();
				trackAnimation = undefined;
				moving = active.axis === 'x';
			}
		}

		const dt = event.timeStamp - active.time;
		if (dt > 0) {
			active.velocity =
				active.axis === 'x'
					? (event.clientX - active.lastX) / dt
					: (event.clientY - active.lastY) / dt;
		}
		active.lastX = event.clientX;
		active.lastY = event.clientY;
		active.time = event.timeStamp;
		if (reducedMotion) return;
		if (active.axis === 'y') {
			const boundary = Math.min(active.verticalLimit, 32);
			const linear = active.verticalLimit - boundary;
			const pull = Math.max(0, active.verticalStart + dy);
			const offset =
				boundary && pull > linear
					? linear + boundary * (1 - Math.exp(-(pull - linear) / boundary))
					: Math.min(pull, linear);
			active.verticalOffset = offset;
			active.scale = 1 - 0.18 * Math.min(1, offset / 96);
			active.frame?.style.setProperty('transform', `translateY(${offset}px)`);
			active.frame?.style.setProperty('scale', String(active.scale));
			return;
		}

		const proposed = active.origin + dx;
		const first = Math.max(0, currentIndex - 1);
		const last = Math.min(photos.length - 1, currentIndex + 1);
		const nearest = -Math.max(first, Math.min(last, -proposed / trackWidth)) * trackWidth;
		const past = proposed - nearest;
		const resisted = past / (1 + (3 * Math.abs(past)) / trackWidth);
		element.style.transform = translate(nearest + resisted);
		active.scale = 1 - 0.18 * Math.min(1, (Math.abs(dx) * 2) / trackWidth);
		active.frame?.style.setProperty('scale', String(active.scale));
	}

	function handlePointerEnd(event: PointerEvent) {
		const active = swipe;
		if (!active || event.pointerId !== active.pointerId) return;
		swipe = undefined;
		if (!active.axis || !track) return;
		const dx = event.clientX - active.x;
		const velocity = event.timeStamp - active.time > 80 ? 0 : active.velocity;
		const cancelled = event.type === 'pointercancel' || event.type === 'lostpointercapture';
		if (active.axis === 'y') {
			const distance = event.clientY - active.y;
			if (!cancelled && distance > 12 && distance + (reducedMotion ? 0 : velocity * 100) > 96) {
				onClose(reducedMotion ? 0 : velocity);
				return;
			}
			const frame = active.frame;
			frame?.style.removeProperty('transform');
			frame?.style.removeProperty('scale');
			dismissAnimation?.cancel();
			if (!reducedMotion && active.verticalOffset) {
				dismissAnimation = frame?.animate(
					[
						{ transform: `translateY(${active.verticalOffset}px)`, scale: active.scale },
						{ transform: 'none', scale: 1 }
					],
					{ duration: 260, easing: PHOTO_EASING }
				);
			}
			settleTrack(
				readOffset(track, -currentIndex * trackWidth),
				-currentIndex * trackWidth,
				reducedMotion ? 0 : 260
			);
			return;
		}
		const projected = reducedMotion
			? dx
			: active.origin + currentIndex * trackWidth + dx + 150 * velocity;
		const threshold = reducedMotion ? 50 : trackWidth / 2;
		const step = projected > threshold ? -1 : projected < -threshold ? 1 : 0;
		const next = Math.max(0, Math.min(photos.length - 1, currentIndex + step));
		active.frame?.style.removeProperty('scale');
		if (!reducedMotion && active.scale < 1) {
			active.frame?.animate?.([{ scale: active.scale }, { scale: 1 }], {
				duration: 220,
				easing: PHOTO_EASING
			});
		}
		if (!cancelled && next !== currentIndex && onNavigate) {
			releaseVelocity = velocity;
			onNavigate(next);
			return;
		}
		const offset = readOffset(track, -currentIndex * trackWidth);
		settleTrack(offset, -currentIndex * trackWidth, reducedMotion ? 0 : 260, velocity);
	}

	function handlePhotoClick(event: MouseEvent) {
		if (!suppressClick || event.detail === 0) onClose(0, event.detail === 0);
		suppressClick = false;
	}

	// --- 日期格式 ---
	let photoDate = $derived(formatAlbumPhotoDateTime(currentPhoto.date, $locale));

	// --- 复制链接 ---
	let copyState = $state<'idle' | 'copied' | 'failed'>('idle');
	let copyEpoch = 0;
	let copyLabel = $derived(
		$t(
			copyState === 'copied'
				? 'album.copied'
				: copyState === 'failed'
					? 'common.copy_error'
					: 'common.copy_link'
		)
	);
	let copyTimeout: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => {
		trackAnimation?.cancel();
		detailAnimation?.cancel();
		dismissAnimation?.cancel();
		copyEpoch++;
		clearTimeout(copyTimeout);
	});

	async function handleCopyLink() {
		const epoch = ++copyEpoch;
		const url = new URL(resolve(`${getAlbumPhotoPath(currentPhoto)}/`), window.location.origin);
		clearTimeout(copyTimeout);
		try {
			await navigator.clipboard.writeText(url.href);
			if (epoch === copyEpoch) copyState = 'copied';
		} catch {
			if (epoch === copyEpoch) copyState = 'failed';
		}
		if (epoch === copyEpoch)
			copyTimeout = setTimeout(() => {
				copyState = 'idle';
			}, 2000);
	}

	// --- 参数/信息行是否有数据 ---
	let hasShootingParams = $derived(
		currentPhoto.aperture ||
			currentPhoto.focalLength ||
			currentPhoto.exposureTime ||
			currentPhoto.iso ||
			currentPhoto.exposureCompensation !== undefined
	);

	let hasSceneSettings = $derived(
		currentPhoto.exposureProgram ||
			currentPhoto.meteringMode ||
			currentPhoto.whiteBalance ||
			currentPhoto.flash !== undefined
	);

	// --- 滚动渐变 ---
	let infoScrollEl = $state<HTMLElement>();
	let showTopFade = $state(false);
	let showBottomFade = $state(false);

	function updateFade() {
		if (!infoScrollEl) return;
		showTopFade = infoScrollEl.scrollTop > 2;
		showBottomFade =
			infoScrollEl.scrollHeight - infoScrollEl.scrollTop - infoScrollEl.clientHeight > 2;
	}

	$effect(() => {
		const requestedIndex = currentIndex;
		copyEpoch++;
		clearTimeout(copyTimeout);
		copyState = 'idle';
		refreshGlassBackground();
		// 切换照片时重置信息面板滚动位置，不允许残留上一张照片的滚动状态
		if (infoScrollEl) infoScrollEl.scrollTop = 0;
		// 下一帧重新计算上下渐隐状态
		requestAnimationFrame(() => {
			if (requestedIndex === currentIndex) updateFade();
		});
	});
</script>

<!-- 参数行：icon (14px, text-white/50) + mono text -->
{#snippet paramRow(icon: import('svelte').Snippet, text: string)}
	<div class="flex items-center gap-1.5 text-sm text-white/70">
		<span class="shrink-0 text-white/50">{@render icon()}</span>
		<span class="font-mono">{text}</span>
	</div>
{/snippet}

<!-- 信息行：icon (14px) + label (text-white/50) | value (mono, right) -->
{#snippet infoRow(icon: import('svelte').Snippet, label: string, value: string)}
	<div class="flex items-center justify-between gap-3 text-sm text-white/70">
		<span class="flex shrink-0 items-center gap-2 text-white/50">
			{@render icon()}
			{label}
		</span>
		<Marquee text={value} class="min-w-0 shrink text-right font-mono" fadeSize="1.5rem" autoPlay />
	</div>
{/snippet}

<svelte:window onkeydown={handleKeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={dialog}
	use:followPage={true}
	class="photo-lightbox-stage z-loader fixed inset-0 overflow-hidden overscroll-none bg-black"
	transition:fade={{ duration: reducedMotion ? 150 : 0 }}
	onoutrostart={() => {
		if (!dialog) return;
		dialog.inert = true;
		dialog.style.pointerEvents = 'none';
	}}
	onclick={(event) => onClose(0, event.detail === 0)}
	role="dialog"
	tabindex="-1"
	aria-modal="true"
	aria-label={currentPhoto.title ||
		currentPhoto.alt ||
		currentPhoto.description ||
		currentPhoto.filename}
>
	<span class="sr-only" role="status"
		>{currentIndex + 1} / {photos.length} · {currentPhoto.title ||
			currentPhoto.alt ||
			currentPhoto.filename}</span
	>
	<div
		class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(255,255,255,0.045),transparent_48%)]"
	></div>
	<div
		class="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(255,255,255,0.018),transparent_20%,transparent_78%,rgba(255,255,255,0.012))]"
	></div>

	<!-- 关闭按钮 -->
	<LiquidGlass
		tag="button"
		variant="control"
		contentLayout="center"
		onclick={(e: MouseEvent) => {
			e.stopPropagation();
			onClose(0, e.detail === 0);
		}}
		class="lightbox-close absolute top-4 right-4 z-10 inline-flex min-h-11 !w-auto min-w-11 rounded-full !p-0 text-white transition-all hover:bg-white/20"
		tilt={false}
		title={$t('common.close')}
		aria-label={$t('common.close')}
	>
		<span class="flex items-center justify-center p-2">
			<X size={20} />
		</span>
	</LiquidGlass>

	<!-- 内容容器：移动端整体纵向滚动；桌面端居中 -->
	<div
		data-photo-scroll
		class="flex h-full w-full flex-col overflow-y-auto overscroll-contain md:p-4"
		onclick={stopPropagation}
	>
		<!-- 照片+信息整体：桌面两列 Grid，共享明确可用高度 -->
		<div
			class="mx-auto flex w-full flex-col md:my-auto md:grid md:max-h-[calc(100dvh-32px)] md:grid-cols-[minmax(0,1fr)_320px] md:items-start md:gap-6"
			style="max-width: {wrapperWidth}px; --lightbox-content-height: {maxPhotoHeight}px;"
		>
			<!-- 图片区域 -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class="photo-viewport group/photo relative max-h-[45dvh] shrink-0 cursor-pointer md:max-h-none md:justify-self-center"
				style="aspect-ratio: {CONTAINER_ASPECT}; {isMobile
					? ''
					: `max-height: ${maxPhotoHeight}px; width: ${photoContainerWidth}px;`}"
				bind:this={photoViewport}
				bind:clientWidth={trackWidth}
				class:photo-motion={moving}
				onclick={handlePhotoClick}
				onpointerdown={handlePointerDown}
				onpointermove={handlePointerMove}
				onpointerup={handlePointerEnd}
				onpointercancel={handlePointerEnd}
				onlostpointercapture={handlePointerEnd}
			>
				<div class="photo-window pointer-events-none absolute inset-0">
					<div
						bind:this={track}
						class="photo-track pointer-events-none absolute inset-0"
						style:--photo-offset={`${-currentIndex * 100}%`}
					>
						{#each slides as { photo, index } (index)}
							{@const dimensions = getPhotoDisplay(photo)}
							{@const previewUrl = preview?.path === photo.path ? preview.url : undefined}
							<div
								class="photo-slide absolute inset-y-0 w-full"
								class:photo-slide-current={index === currentIndex}
								style:left={`${index * 100}%`}
								aria-hidden={index !== currentIndex}
							>
								<div
									class="content-corners absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl bg-[#050505] shadow-[0_28px_80px_rgba(0,0,0,0.72)] ring-1 ring-white/10"
									style:width={`${dimensions.width}px`}
									style:height={`${dimensions.height}px`}
									data-current-photo={index === currentIndex ? '' : undefined}
								>
									{#if previewUrl}
										<img
											src={previewUrl}
											alt=""
											class="photo-preview absolute inset-0 size-full object-contain"
											class:photo-preview-loaded={loadedPreviewPath === photo.path}
										/>
									{/if}
									<LazyImage
										src={albumSlideSource(
											photo,
											index === currentIndex || index === motionOrigin,
											publicContentPaths.albumMedia
										)}
										alt={photo.alt || photo.title || photo.description || photo.filename}
										fit="contain"
										class={previewUrl ? '!bg-transparent' : ''}
										onload={() => {
											if (previewUrl) loadedPreviewPath = photo.path;
										}}
										fill
										loading="eager"
										fetchpriority={index === currentIndex ? 'high' : 'low'}
									/>
								</div>
							</div>
						{/each}
					</div>
				</div>

				{#if hasPrev}
					<LightboxNavButton position="left" onclick={goPrev} label={$t('album.previous_photo')}>
						{#snippet icon()}<ChevronLeft size={20} />{/snippet}
					</LightboxNavButton>
				{/if}

				{#if hasNext}
					<LightboxNavButton position="right" onclick={goNext} label={$t('album.next_photo')}>
						{#snippet icon()}<ChevronRight size={20} />{/snippet}
					</LightboxNavButton>
				{/if}
			</div>

			<!-- 照片信息：桌面固定高度独立滚动，移动端自然高度随内容容器滚动 -->
			<div class="min-h-0 md:h-[var(--lightbox-content-height)]">
				<div bind:this={infoMotion} class="lightbox-details w-full text-white md:h-full">
					<FadeEdge
						bind:ref={infoScrollEl}
						orientation="vertical"
						showStart={showTopFade}
						showEnd={showBottomFade}
						fadeSize="2rem"
						visible={!isMobile}
						class="overflow-visible px-4 pb-[calc(16px+env(safe-area-inset-bottom))] md:h-full md:overflow-y-auto md:overscroll-contain md:pr-2 md:pl-0 md:[scrollbar-gutter:stable]"
						onscroll={updateFade}
					>
						{#if currentPhoto.title}
							<h3 class="mb-2 text-base font-semibold text-white md:text-lg">
								{currentPhoto.title}
							</h3>
						{/if}
						{#if currentPhoto.description}
							<p class="mb-3 text-sm text-white/80 md:mb-4">{currentPhoto.description}</p>
						{/if}

						<div class="mb-3 flex items-center gap-2">
							<span class="font-mono text-lg font-medium text-white/90">{photoDate}</span>
							<LiquidGlass
								tag="button"
								variant="control"
								contentLayout="center"
								blur={6}
								onclick={handleCopyLink}
								class="inline-flex !w-auto rounded-full !p-0 text-white/50 transition-all hover:bg-white/20 hover:text-white"
								tilt={false}
								title={copyLabel}
								aria-label={copyLabel}
							>
								<span class="flex items-center gap-1 px-2 py-1">
									{#if copyState === 'copied'}
										<Check size={12} class="text-green-400" />
									{:else}
										<Copy size={12} />
									{/if}
								</span>
							</LiquidGlass>
						</div>

						{#if copyState === 'failed'}<p role="status" class="mb-2 text-sm">{copyLabel}</p>{/if}
						{#if currentPhoto.location}
							<p class="mb-3 flex items-start gap-2 text-sm break-words text-white/80">
								<MapPin size={16} class="mt-0.5 shrink-0" />{currentPhoto.location}
							</p>
						{/if}
						<RelatedTrips photo={getAlbumPhotoPath(currentPhoto)} />
						{#if currentPhoto.gps}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a
								href={getMapUrl(currentPhoto.gps, $locale, currentPhoto.coordType || 'wgs84')}
								target="_blank"
								rel="noopener noreferrer"
								class="mb-3 flex items-start gap-2 text-sm text-white/70 transition-colors hover:text-white"
								title={getMapName($locale)}
							>
								<MapPin size={16} class="mt-0.5 shrink-0" />
								<div class="flex flex-col gap-0.5 font-mono">
									<span>{formatDMS(currentPhoto.gps.latitude, true)}</span>
									<span>{formatDMS(currentPhoto.gps.longitude, false)}</span>
									{#if currentPhoto.gpsDirection !== undefined && currentPhoto.gpsDirection !== null}
										<span class="text-white/50">
											{$t('album.gps_direction')}: {formatDirection(
												currentPhoto.gpsDirection,
												$locale
											)}
										</span>
									{/if}
								</div>
								<ExternalLink size={12} class="mt-0.5 shrink-0 opacity-60" />
							</a>
						{/if}

						{#if currentPhoto.altitude !== undefined && currentPhoto.altitude !== null}
							{@render paramRow(mountain_icon, `${currentPhoto.altitude}m`)}
						{/if}

						<!-- 相机 & 镜头 -->
						{#if currentPhoto.make || currentPhoto.model || currentPhoto.lensModel}
							<div class="mb-4 flex items-start gap-2 text-sm text-white/70">
								<div class="mt-0.5 flex shrink-0 items-center gap-1">
									<BrandIcon make={currentPhoto.make} model={currentPhoto.model} size="size-4" />
								</div>
								<div class="flex flex-col gap-0.5">
									{#if currentPhoto.make || currentPhoto.model}
										<span>{formatDeviceName(currentPhoto.make, currentPhoto.model)}</span>
									{/if}
									{#if currentPhoto.lensModel}
										<span class="font-mono text-xs text-white/50">{currentPhoto.lensModel}</span>
									{/if}
								</div>
							</div>
						{/if}

						{#if hasShootingParams || hasSceneSettings}
							<div class="mb-3 grid grid-cols-2 gap-4 border-t border-white/10 pt-3">
								{#if hasShootingParams}
									<div class="space-y-1">
										{#if currentPhoto.aperture}
											{@render paramRow(
												aperture_icon,
												`ƒ/${formatAperture(currentPhoto.aperture).slice(2)}`
											)}
										{/if}
										{#if currentPhoto.focalLength}
											{@render paramRow(
												focus_icon,
												`${formatFocalLength(currentPhoto.focalLength)}${currentPhoto.focalLengthIn35mm && currentPhoto.focalLengthIn35mm !== Math.round(currentPhoto.focalLength) ? ` (${$t('album.focal_length_35mm')} ${currentPhoto.focalLengthIn35mm}mm)` : ''}`
											)}
										{/if}
										{#if currentPhoto.exposureTime}
											{@render paramRow(sun_icon, formatExposureTime(currentPhoto.exposureTime))}
										{/if}
										{#if currentPhoto.iso}
											{@render paramRow(gauge_icon, `ISO ${currentPhoto.iso}`)}
										{/if}
										{#if currentPhoto.exposureCompensation !== undefined && currentPhoto.exposureCompensation !== null}
											{@render paramRow(
												sun_icon,
												formatExposureComp(currentPhoto.exposureCompensation)
											)}
										{/if}
									</div>
								{/if}

								{#if hasSceneSettings}
									<div class="space-y-1">
										{#if currentPhoto.exposureProgram}
											{@render paramRow(
												sun_icon,
												lookupEnumValue('exposure_program', currentPhoto.exposureProgram)
											)}
										{/if}
										{#if currentPhoto.meteringMode}
											{@render paramRow(
												focus_icon,
												lookupEnumValue('metering_mode', currentPhoto.meteringMode)
											)}
										{/if}
										{#if currentPhoto.whiteBalance}
											{@render paramRow(
												droplets_icon,
												lookupEnumValue('white_balance', currentPhoto.whiteBalance)
											)}
										{/if}
										{#if currentPhoto.flash !== undefined && currentPhoto.flash !== null}
											{@render paramRow(zap_icon, lookupEnumValue('flash', currentPhoto.flash))}
										{/if}
									</div>
								{/if}
							</div>
						{/if}

						<!-- 底部信息 -->
						<div class="space-y-1 border-t border-white/10 pt-3">
							{#if currentPhoto.width && currentPhoto.height}
								{@render infoRow(
									frame_icon,
									$t('album.dimensions'),
									`${currentPhoto.width} × ${currentPhoto.height}`
								)}
							{/if}
							{#if currentPhoto.colorSpace}
								{@render infoRow(
									blend_icon,
									$t('album.color_space'),
									lookupEnumValue('colorSpace', currentPhoto.colorSpace)
								)}
							{/if}
							{#if currentPhoto.colorProfile}
								{@render infoRow(layers_icon, $t('album.color_profile'), currentPhoto.colorProfile)}
							{/if}
							<div class="flex items-center justify-between">
								<span class="text-sm text-white/50">
									{currentIndex + 1} / {photos.length}
								</span>
							</div>
						</div>
					</FadeEdge>
				</div>
			</div>
		</div>
	</div>
</div>

{#snippet mountain_icon()}<Mountain size={14} />{/snippet}
{#snippet aperture_icon()}<Aperture size={14} />{/snippet}
{#snippet focus_icon()}<Focus size={14} />{/snippet}
{#snippet sun_icon()}<Sun size={14} />{/snippet}
{#snippet gauge_icon()}<Gauge size={14} />{/snippet}
{#snippet droplets_icon()}<Droplets size={14} />{/snippet}
{#snippet zap_icon()}<Zap size={14} />{/snippet}
{#snippet frame_icon()}<Frame size={14} />{/snippet}
{#snippet blend_icon()}<Blend size={14} />{/snippet}
{#snippet layers_icon()}<Layers size={14} />{/snippet}

<style>
	.photo-viewport {
		touch-action: pan-y pinch-zoom;
	}
	@media (max-width: 767px) {
		.photo-viewport {
			touch-action: pinch-zoom;
			touch-action: pan-down pinch-zoom;
		}
	}

	.photo-track {
		transform: translate3d(var(--photo-offset), 0, 0);
	}

	.photo-slide:not(.photo-slide-current) {
		visibility: hidden;
	}

	.photo-motion .photo-window {
		clip-path: inset(-100px 0);
	}

	.photo-motion .photo-track {
		will-change: transform;
	}

	.photo-motion .photo-slide {
		visibility: visible;
	}

	.photo-preview {
		transition: visibility 0s 500ms;
	}

	.photo-preview-loaded {
		visibility: hidden;
	}

	:global(:root.album-photo-transition) {
		--album-photo-duration: 540ms;
	}

	@media (min-width: 768px) {
		:global(:root.album-photo-transition) {
			--album-photo-duration: 360ms;
		}

		:global(:root.album-photo-keyboard) {
			--album-photo-duration: 260ms;
		}
	}

	:global(:root.album-photo-transition::view-transition) {
		pointer-events: none;
	}

	:global(:root.album-photo-transition::view-transition-old(root)) {
		animation: none;
		opacity: 0;
	}

	:global(:root.album-photo-transition::view-transition-new(root)) {
		animation: none;
		opacity: 1;
	}

	:global(:root.album-photo-transition::view-transition-group(album-photo-frame)) {
		z-index: 1;
		animation-duration: var(--album-photo-duration);
		animation-timing-function: var(--album-photo-ease, cubic-bezier(0.32, 0.72, 0, 1));
	}

	:global(:root.album-photo-transition::view-transition-old(album-photo-frame)),
	:global(:root.album-photo-transition::view-transition-new(album-photo-frame)) {
		height: 100%;
		object-fit: contain;
		mix-blend-mode: normal;
	}

	:global(:root.album-photo-transition::view-transition-image-pair(album-photo-frame)) {
		overflow: hidden;
		animation: album-photo-frame-radius var(--album-photo-duration)
			var(--album-photo-ease, cubic-bezier(0.32, 0.72, 0, 1)) both;
	}

	:global(:root.album-photo-transition::view-transition-old(album-photo-frame)) {
		animation: album-photo-frame-out var(--album-photo-duration) step-end both;
	}

	:global(:root.album-photo-transition::view-transition-new(album-photo-frame)) {
		animation: album-photo-frame-in var(--album-photo-duration) step-end both;
	}

	@keyframes -global-album-photo-frame-radius {
		from {
			border-radius: var(--album-photo-radius-from, 12px);
		}
		to {
			border-radius: var(--album-photo-radius-to, 12px);
		}
	}

	@keyframes -global-album-photo-frame-out {
		0% {
			opacity: 1;
		}
		55%,
		100% {
			opacity: 0;
		}
	}

	@keyframes -global-album-photo-frame-in {
		0% {
			opacity: 0;
		}
		55%,
		100% {
			opacity: 1;
		}
	}

	:global(:root.album-photo-transition .lightbox-close) {
		view-transition-name: album-photo-close;
	}

	:global(:root.album-photo-transition .lightbox-details) {
		view-transition-name: album-photo-details;
	}

	:global(:root.album-photo-transition [data-lightbox-nav='left']) {
		view-transition-name: album-photo-prev;
	}

	:global(:root.album-photo-transition [data-lightbox-nav='right']) {
		view-transition-name: album-photo-next;
	}

	:global(:root.album-photo-transition::view-transition-group(album-photo-close)),
	:global(:root.album-photo-transition::view-transition-group(album-photo-details)),
	:global(:root.album-photo-transition::view-transition-group(album-photo-prev)),
	:global(:root.album-photo-transition::view-transition-group(album-photo-next)) {
		animation-duration: var(--album-photo-duration);
	}

	:global(:root.album-photo-opening::view-transition-new(album-photo-close)),
	:global(:root.album-photo-opening::view-transition-new(album-photo-details)),
	:global(:root.album-photo-opening::view-transition-new(album-photo-prev)),
	:global(:root.album-photo-opening::view-transition-new(album-photo-next)) {
		animation: album-photo-ui-enter var(--album-photo-duration) linear both;
	}

	:global(:root.album-photo-closing::view-transition-old(album-photo-close)),
	:global(:root.album-photo-closing::view-transition-old(album-photo-details)),
	:global(:root.album-photo-closing::view-transition-old(album-photo-prev)),
	:global(:root.album-photo-closing::view-transition-old(album-photo-next)) {
		animation: album-photo-ui-exit var(--album-photo-duration) linear both;
	}

	@keyframes -global-album-photo-ui-enter {
		0%,
		50% {
			opacity: 0;
		}
		100% {
			opacity: 1;
		}
	}

	@keyframes -global-album-photo-ui-exit {
		0% {
			opacity: 1;
		}
		30%,
		100% {
			opacity: 0;
		}
	}
</style>
