<script lang="ts">
	/**
	 * 时光相册页面
	 *
	 * 灯箱通过 replaceState 只替换当前历史记录，不新增历史条目，
	 * 不触发 SvelteKit 的 load 函数，避免网格状态被重置。
	 * 关闭时使用打开前保存的 returnUrl 恢复相册 URL，禁止 history.back()。
	 * 月份筛选通过 pushState 映射到 URL。
	 *
	 * URL 格式：
	 * - /albums/         → 最新年份网格
	 * - /albums/2025/    → 指定年份网格
	 * - /albums/2025/03/ → 指定年份+月份网格
	 * - /albums/2025/03/15/d4f8e2a1/ → 灯箱
	 */
	import { onMount, onDestroy, tick } from 'svelte';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { sidebarState, headerState } from '$lib/stores/app.svelte';
	import { t, locale } from '$lib/i18n/store';
	import AlbumSidebar from '$lib/components/albums/AlbumSidebar.svelte';
	import AlbumGrid from '$lib/components/albums/AlbumGrid.svelte';
	import YearNav from '$lib/components/albums/YearNav.svelte';
	import StatusState from '$lib/components/ui/feedback/StatusState.svelte';
	import { lightboxState } from '$lib/stores/lightbox.svelte';
	import {
		formatCompactAlbumDateTime,
		getAlbumPhotoDate,
		getAlbumPhotoPath
	} from '$lib/utils/domain/album';
	import type { Photo } from '$lib/types/album';
	import type { SidebarViewMode } from '$lib/types/sidebar';
	import type { PageData } from './$types';
	import { Calendar, Camera, Images } from 'lucide-svelte';

	let { data }: { data: PageData } = $props();

	const ALBUM_MODES: SidebarViewMode[] = [
		{ id: 'date', label: 'album.date', icon: Calendar },
		{ id: 'device', label: 'album.device', icon: Camera }
	];

	let sidebarListId = $state('');
	let headerNavId = $state('');

	let activeMonthId = $state('');
	let activeDevice = $state('');
	let activeDeviceMonth = $state('');
	let filterDevice = $state('');
	let albumGrid = $state<ReturnType<typeof AlbumGrid>>();

	function setDeviceFilter(device: string) {
		if (filterDevice === device) return;
		const update = () => (filterDevice = device);
		const keyboard = document.activeElement?.matches(':focus-visible') ?? false;
		if (albumGrid) albumGrid.changeFilter(update, keyboard);
		else update();
	}

	// 从 load 函数初始化月份
	$effect.pre(() => {
		if (data.activeMonthId && data.activeMonthId !== activeMonthId) {
			activeMonthId = data.activeMonthId;
			sidebarState.setFilter(data.activeMonthId, () => clearMonthFilter());
		}
	});

	let allPhotos = $derived.by(() => {
		const photos: Photo[] = [];
		for (const yearGroup of data.yearGroups) {
			for (const month of yearGroup.months) {
				photos.push(...month.photos);
			}
		}
		return photos;
	});

	let filteredPhotos = $derived(
		filterDevice ? allPhotos.filter((p) => (p.model || 'Unknown') === filterDevice) : allPhotos
	);

	let filteredYearGroups = $derived.by(() => {
		if (!filterDevice) return data.yearGroups;
		return data.yearGroups
			.map((yg) => ({
				...yg,
				months: yg.months
					.map((m) => ({
						...m,
						photos: m.photos.filter((p) => (p.model || 'Unknown') === filterDevice)
					}))
					.filter((m) => m.photos.length > 0)
			}))
			.filter((yg) => yg.months.length > 0);
	});

	// --- URL 构建 ---
	function getPhotoUrl(photo: Photo): `/albums/${string}/` {
		return `${getAlbumPhotoPath(photo)}/`;
	}

	function getYearUrl(year: number): `/albums/${string}/` {
		return `/albums/${year}/`;
	}

	function getMonthUrl(year: number, monthId: string): `/albums/${string}/` {
		const month = monthId.split('-')[1];
		return `/albums/${year}/${month}/`;
	}

	function getPhotoPageTitle(photo: Photo): string {
		return `${formatCompactAlbumDateTime(photo.date)} | ${$t('nav.album')}`;
	}

	/** 选择设备的回调（sidebar setList/updateList 共用） */
	function handleSelectDevice(device: string, monthId?: string) {
		activeDevice = device;
		activeDeviceMonth = monthId || '';
		setDeviceFilter(device);
		sidebarState.setFilter(device, () => {
			activeDevice = '';
			activeDeviceMonth = '';
			setDeviceFilter('');
			sidebarState.clearFilter();
		});
	}

	function clearMonthFilter() {
		activeMonthId = '';
		sidebarState.clearFilter();
		replaceState(resolve(getYearUrl(data.currentYear)), {});
	}

	function selectMonth(monthId: string) {
		activeMonthId = monthId;
		activeDevice = '';
		activeDeviceMonth = '';
		setDeviceFilter('');
		sidebarState.setFilter(monthId, () => clearMonthFilter());
		pushState(resolve(getMonthUrl(data.currentYear, monthId)), {});
	}

	// 灯箱内部沿用浅路由：照片状态与 URL 一起提交。
	let focusTrigger: HTMLButtonElement | undefined;
	let photoTransition: { skip: () => void } | undefined;

	function getThumbnail(photo: Photo | undefined) {
		return photo
			? document.querySelector<HTMLButtonElement>(`[data-album-photo="${CSS.escape(photo.path)}"]`)
			: null;
	}

	function thumbnailIsVisible(thumbnail: HTMLButtonElement) {
		const bounds = thumbnail.getBoundingClientRect();
		const scrollRegion = thumbnail.closest('.main-content')?.getBoundingClientRect();
		return (
			bounds.width > 0 &&
			bounds.height > 0 &&
			bounds.left < window.innerWidth &&
			bounds.right > 0 &&
			bounds.top < (scrollRegion?.bottom ?? window.innerHeight) &&
			bounds.bottom > (scrollRegion?.top ?? 0)
		);
	}

	function runPhotoTransition(
		thumbnail: HTMLButtonElement | null,
		opening: boolean,
		keyboard: boolean,
		update: () => void
	) {
		photoTransition?.skip();
		const source = opening
			? thumbnail
			: document.querySelector<HTMLElement>('.photo-lightbox-stage [data-current-photo]');
		if (
			!source ||
			!thumbnail ||
			!thumbnailIsVisible(thumbnail) ||
			!document.startViewTransition ||
			window.matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			update();
			return;
		}

		const root = document.documentElement;
		const frameName = 'album-photo-frame';
		const classes = [
			'album-photo-transition',
			opening ? 'album-photo-opening' : 'album-photo-closing'
		];
		if (keyboard) classes.push('album-photo-keyboard');
		let target: HTMLElement | null = null;
		let active = true;
		let transition: ViewTransition;
		const clean = () => {
			if (!active) return;
			active = false;
			source.style.removeProperty('view-transition-name');
			target?.style.removeProperty('view-transition-name');
			root.classList.remove(...classes);
			photoTransition = undefined;
		};

		source.style.viewTransitionName = frameName;
		root.classList.add(...classes);
		try {
			transition = document.startViewTransition(async () => {
				if (!active) return;
				source.style.removeProperty('view-transition-name');
				update();
				await tick();
				if (!active) return;
				target = opening
					? document.querySelector<HTMLElement>('.photo-lightbox-stage [data-current-photo]')
					: thumbnail;
				if (target?.isConnected) target.style.viewTransitionName = frameName;
				else transition.skipTransition();
			});
		} catch {
			clean();
			update();
			return;
		}
		photoTransition = {
			skip: () => {
				clean();
				transition.skipTransition();
			}
		};
		void transition.ready.catch(() => {});
		void transition.finished.then(clean, clean);
	}

	function openLightbox(
		photo: Photo,
		index: number,
		trigger: HTMLButtonElement,
		keyboard: boolean
	) {
		focusTrigger = trigger;
		const image = trigger.querySelector('img');
		const previewUrl = image?.naturalWidth ? image.currentSrc || image.src : undefined;
		const returnUrl = page.url.pathname + page.url.search;
		const photos = filteredPhotos;

		runPhotoTransition(previewUrl ? trigger : null, true, keyboard, () => {
			lightboxState.returnUrl = returnUrl;
			lightboxState.pageTitle = getPhotoPageTitle(photo);
			lightboxState.open(photos, index, previewUrl);
			replaceState(resolve(getPhotoUrl(photo)), { albumLightbox: true, photoId: photo.filename });
		});
	}

	function restoreAlbumFocus(photo: Photo | undefined) {
		void tick().then(() => {
			if (lightboxState.isOpen) return;
			const target = focusTrigger?.isConnected
				? focusTrigger
				: (getThumbnail(photo) ?? document.getElementById('album-year-heading'));
			target?.focus({ preventScroll: true });
			focusTrigger = undefined;
		});
	}

	function closeLightbox() {
		if (!lightboxState.isOpen) return;
		const photo = lightboxState.photos[lightboxState.currentIndex];
		const returnUrl = lightboxState.returnUrl || getYearUrl(data.currentYear);
		const keyboard = document.activeElement?.matches(':focus-visible') ?? false;

		runPhotoTransition(getThumbnail(photo), false, keyboard, () => {
			lightboxState.close();
			replaceState(resolve(returnUrl as `/albums/${string}/`), {});
			restoreAlbumFocus(photo);
		});
	}

	function handleLightboxNavigate(index: number) {
		photoTransition?.skip();
		lightboxState.navigate(index);
		const photo = lightboxState.photos[index];
		if (photo) {
			lightboxState.pageTitle = getPhotoPageTitle(photo);
			replaceState(resolve(getPhotoUrl(photo)), { albumLightbox: true, photoId: photo.filename });
		}
	}

	// 注册回调到 store 供 layout 调用
	$effect(() => {
		lightboxState.onClose = closeLightbox;
		lightboxState.onNavigate = handleLightboxNavigate;
		return () => {
			if (lightboxState.onClose === closeLightbox) lightboxState.onClose = null;
			if (lightboxState.onNavigate === handleLightboxNavigate) lightboxState.onNavigate = null;
		};
	});

	// 灯箱标题同步
	$effect(() => {
		if (lightboxState.isOpen && lightboxState.photos[lightboxState.currentIndex]) {
			lightboxState.pageTitle = getPhotoPageTitle(lightboxState.photos[lightboxState.currentIndex]);
		}
	});

	// 浏览器前进/后退
	function handlePopstate(e: PopStateEvent) {
		photoTransition?.skip();
		const state = e.state as { photoId?: string } | null;
		if (state?.photoId) {
			const index = filteredPhotos.findIndex((p) => p.filename === state.photoId);
			if (index >= 0) {
				if (!lightboxState.isOpen) {
					lightboxState.returnUrl = getYearUrl(data.currentYear);
					lightboxState.open(filteredPhotos, index);
				} else {
					lightboxState.navigate(index);
				}
			}
		} else if (lightboxState.isOpen) {
			const photo = lightboxState.photos[lightboxState.currentIndex];
			lightboxState.close();
			restoreAlbumFocus(photo);
		}
	}

	// 深链接：页面加载时检查 URL 中的 photo 参数，自动打开灯箱
	onMount(() => {
		if (data.deepLinkPhotoId) {
			const photoId = data.deepLinkPhotoId;
			const index = filteredPhotos.findIndex((p) => p.filename === photoId);
			if (index >= 0) {
				// 深链接打开：历史栈中没有相册网格记录，关闭时进入照片所属的月份相册
				const photo = filteredPhotos[index];
				const date = getAlbumPhotoDate(photo.date).toPlainDate();
				lightboxState.returnUrl = getMonthUrl(date.year, date.toPlainYearMonth().toString());
				lightboxState.open(filteredPhotos, index);
				lightboxState.pageTitle = getPhotoPageTitle(photo);
				replaceState(resolve(page.url.pathname as `/albums/${string}/`), {
					albumLightbox: true,
					photoId
				});
			}
		}

		// 从 load 函数初始化的月份，滚动到对应位置
		if (data.activeMonthId) {
			requestAnimationFrame(() => {
				document.getElementById(`month-${data.activeMonthId}`)?.scrollIntoView({ block: 'start' });
			});
		}
	});

	// --- Header 年份导航 ---
	function switchYear(year: number) {
		photoTransition?.skip();
		if (lightboxState.isOpen) lightboxState.close();
		goto(resolve(getYearUrl(year)), { replaceState: true, noScroll: true });
	}

	function initHeaderNav() {
		const years = data.albumIndex?.years || [];
		if (years.length > 1) {
			headerNavId = headerState.setMiddle(
				YearNav,
				{ years, currentYear: data.currentYear, onSelect: switchYear },
				'album-year-nav'
			);
		}
	}

	function updateHeaderNav() {
		const years = data.albumIndex?.years || [];
		if (headerNavId) {
			headerState.updateMiddle(headerNavId, {
				years,
				currentYear: data.currentYear,
				onSelect: switchYear
			});
		}
	}

	onMount(() => {
		initHeaderNav();

		sidebarListId = sidebarState.setList(
			AlbumSidebar,
			{
				yearGroups: data.yearGroups,
				activeMonthId,
				activeDevice,
				activeDeviceMonth,
				onSelectMonth: selectMonth,
				onSelectDevice: handleSelectDevice
			},
			'nav.album',
			ALBUM_MODES
		);

		sidebarState.onViewModeChange = () => {
			activeMonthId = '';
			activeDevice = '';
			activeDeviceMonth = '';
			setDeviceFilter('');
			replaceState(resolve(getYearUrl(data.currentYear)), {});
		};
	});

	onDestroy(() => {
		photoTransition?.skip();
		sidebarState.clearList(sidebarListId);
		if (headerNavId) headerState.clearMiddle(headerNavId);
		lightboxState.reset();
	});

	$effect(() => {
		if (sidebarListId) {
			sidebarState.updateList(sidebarListId, {
				yearGroups: data.yearGroups,
				activeMonthId,
				activeDevice,
				activeDeviceMonth,
				onSelectMonth: selectMonth,
				onSelectDevice: handleSelectDevice
			});
		}
		updateHeaderNav();
	});

	// 年份切换时重置筛选状态
	$effect(() => {
		void data.currentYear;
		filterDevice = '';
		activeDevice = '';
		activeDeviceMonth = '';
	});
</script>

<svelte:window onpopstate={handlePopstate} />

{#if data.yearTitle}
	<h1 id="album-year-heading" class="sr-only" tabindex="-1">{data.yearTitle}</h1>
	<p class="px-4 pt-2 text-lg font-semibold md:px-6" aria-hidden="true">{data.yearTitle}</p>
{/if}
{#if data.albumIndex?.totalPhotos === 0}
	<StatusState
		icon={Images}
		code={0}
		title={$t('album.no_photos')}
		description={$t('album.upload_hint')}
		transitionKey={$locale}
		detailLabel={$t('album.index_status')}
		detailValue={$t('album.photo_count', { count: '0' })}
		layout="viewport"
	/>
{:else}
	<AlbumGrid bind:this={albumGrid} yearGroups={filteredYearGroups} onPhotoClick={openLightbox} />
{/if}
