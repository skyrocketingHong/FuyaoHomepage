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
	import { onMount, onDestroy, tick, untrack } from 'svelte';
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
		albumTrips,
		filterAlbum,
		type AlbumTrip,
		getAlbumPhotoDate,
		getAlbumPhotoPath
	} from '$lib/utils/domain/album';
	import type { Photo } from '$lib/types/album';
	import type { SidebarViewMode } from '$lib/types/sidebar';
	import type { PageData } from './$types';
	import Calendar from 'lucide-svelte/icons/calendar';
	import Camera from 'lucide-svelte/icons/camera';
	import Images from 'lucide-svelte/icons/images';
	import MapPin from 'lucide-svelte/icons/map-pin';
	import { loadTripIndex } from '$lib/utils/domain/footprints';
	import type { Trip } from '$lib/utils/domain/travel';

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
	let allTrips = $state.raw<Trip[]>([]);
	let trips = $derived(albumTrips(data.yearGroups, allTrips));
	let activeTrip = $state('');
	let currentTrip = $derived(trips.find((trip) => trip.id === activeTrip));
	const tripMode: SidebarViewMode = { id: 'trip', label: 'album.trips', icon: MapPin };

	function setTripFilter(trip?: AlbumTrip) {
		const next = trip?.id ?? '';
		if (next === activeTrip) return;
		const update = () => {
			activeTrip = next;
		};
		if (albumGrid)
			albumGrid.changeFilter(update, document.activeElement?.matches(':focus-visible') ?? false);
		else update();
		if (!trip) sidebarState.clearFilter();
	}

	$effect(() => {
		if (!sidebarListId || sidebarState.currentListId !== sidebarListId) return;
		sidebarState.availableModes = trips.length ? [...ALBUM_MODES, tripMode] : ALBUM_MODES;
		if (!trips.length && sidebarState.viewMode === 'trip')
			untrack(() => sidebarState.setViewMode('date'));
		if (currentTrip)
			sidebarState.setFilter(currentTrip.title[$locale === 'zh-CN' ? 'zh' : 'en'], () =>
				setTripFilter()
			);
	});

	onMount(() => {
		let active = true;
		if (data.albumIndex.totalPhotos > 0)
			void loadTripIndex()
				.then((records) => {
					if (active) allTrips = records;
				})
				.catch(() => {
					/* Albums remain available without the optional trip index. */
				});
		return () => {
			active = false;
		};
	});
	let albumGrid = $state<ReturnType<typeof AlbumGrid>>();

	function setDeviceFilter(device: string) {
		if (filterDevice === device) return;
		const update = () => (filterDevice = device);
		const keyboard = document.activeElement?.matches(':focus-visible') ?? false;
		if (albumGrid) albumGrid.changeFilter(update, keyboard);
		else update();
	}

	let resetMonthUrl = $state(false);
	$effect(() => {
		if (
			resetMonthUrl &&
			!sidebarState.isMobileDrawerOpen &&
			sidebarState.currentListId === sidebarListId
		) {
			resetMonthUrl = false;
			replaceState(resolve(getYearUrl(data.currentYear)), {});
		}
	});

	let filteredYearGroups = $derived(filterAlbum(data.yearGroups, filterDevice, currentTrip));
	let filteredPhotos = $derived(
		filteredYearGroups.flatMap((group) => group.months.flatMap((month) => month.photos))
	);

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
	let photoTransition: { skip: () => void; frame: () => DOMRect | undefined } | undefined;
	let historyRevision = 0;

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
		update: () => void,
		velocity = 0,
		heldFrame?: DOMRect
	) {
		const interrupted = heldFrame ?? photoTransition?.frame();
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
		const bounds = source.getBoundingClientRect();
		root.style.setProperty(
			'--album-photo-radius-from',
			getComputedStyle(source).borderTopLeftRadius
		);
		const origin = interrupted && bounds.width > 0 && bounds.height > 0 ? interrupted : undefined;
		const oldTransform = source.style.transform;
		const oldOrigin = source.style.transformOrigin;
		if (origin) {
			source.style.transformOrigin = '0 0';
			source.style.transform = `translate(${origin.left - bounds.left}px,${origin.top - bounds.top}px) scale(${origin.width / bounds.width},${origin.height / bounds.height})`;
		}
		let projectionApplied = Boolean(origin);
		const resetFrame = () => {
			if (!projectionApplied) return;
			projectionApplied = false;
			source.style.transform = oldTransform;
			source.style.transformOrigin = oldOrigin;
		};
		if (velocity) {
			const distance = thumbnail.getBoundingClientRect().top - (origin ?? bounds).top;
			if (Math.abs(distance) > 1) {
				const control = Math.max(-0.5, Math.min(1, (0.32 * 540 * velocity) / distance));
				root.style.setProperty('--album-photo-ease', `cubic-bezier(.32,${control},0,1)`);
			}
		}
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
			resetFrame();
			source.style.removeProperty('view-transition-name');
			target?.style.removeProperty('view-transition-name');
			root.classList.remove(...classes);
			root.style.removeProperty('--album-photo-ease');
			root.style.removeProperty('--album-photo-radius-from');
			root.style.removeProperty('--album-photo-radius-to');
			window.removeEventListener('resize', stop);
			preference.removeEventListener('change', stop);
			photoTransition = undefined;
		};
		const preference = matchMedia('(prefers-reduced-motion: reduce)');
		const stop = () => transition.skipTransition();

		source.style.viewTransitionName = frameName;
		root.classList.add(...classes);
		try {
			transition = document.startViewTransition(async () => {
				if (!active) return;
				resetFrame();
				source.style.removeProperty('view-transition-name');
				update();
				await tick();
				if (!active) return;
				target = opening
					? document.querySelector<HTMLElement>('.photo-lightbox-stage [data-current-photo]')
					: thumbnail;
				if (target?.isConnected) {
					target.style.viewTransitionName = frameName;
					root.style.setProperty(
						'--album-photo-radius-to',
						getComputedStyle(target).borderTopLeftRadius
					);
				} else transition.skipTransition();
			});
		} catch {
			clean();
			update();
			return;
		}
		photoTransition = {
			frame: () => {
				try {
					const style = getComputedStyle(root, `::view-transition-group(${frameName})`);
					const matrix = new DOMMatrixReadOnly(style.transform);
					const width = parseFloat(style.width) * matrix.a;
					const height = parseFloat(style.height) * matrix.d;
					return width > 0 && height > 0
						? new DOMRect(matrix.e, matrix.f, width, height)
						: undefined;
				} catch {
					return undefined;
				}
			},
			skip: () => {
				clean();
				transition.skipTransition();
			}
		};
		window.addEventListener('resize', stop);
		preference.addEventListener('change', stop);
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
		const returnUrl = location.pathname + location.search;
		const photos = filteredPhotos;

		runPhotoTransition(previewUrl ? trigger : null, true, keyboard, () => {
			lightboxState.returnUrl = returnUrl;
			lightboxState.pageTitle = getPhotoPageTitle(photo);
			lightboxState.open(photos, index, previewUrl);
			replaceState(resolve(getPhotoUrl(photo)), {
				albumLightbox: true,
				photoId: photo.filename,
				albumReturnUrl: returnUrl
			});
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

	function closeLightbox(velocity = 0, keyboard = false) {
		if (!lightboxState.isOpen) return;
		const photo = lightboxState.photos[lightboxState.currentIndex];
		const returnUrl = lightboxState.returnUrl || getYearUrl(data.currentYear);

		runPhotoTransition(
			getThumbnail(photo),
			false,
			keyboard,
			() => {
				lightboxState.close();
				replaceState(resolve(returnUrl as `/albums/${string}/`), {});
				restoreAlbumFocus(photo);
			},
			velocity
		);
	}

	function handleLightboxNavigate(index: number) {
		photoTransition?.skip();
		lightboxState.navigate(index);
		const photo = lightboxState.photos[index];
		if (photo) {
			lightboxState.pageTitle = getPhotoPageTitle(photo);
			replaceState(resolve(getPhotoUrl(photo)), {
				albumLightbox: true,
				photoId: photo.filename,
				albumReturnUrl: lightboxState.returnUrl
			});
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
	async function handlePopstate() {
		const revision = ++historyRevision;
		const frame = photoTransition?.frame();
		photoTransition?.skip();
		const path = location.pathname;
		const albumRoot = resolve('/albums').replace(/\/$/, '');
		if (path !== albumRoot && !path.startsWith(`${albumRoot}/`)) return;
		await tick();
		if (revision !== historyRevision || location.pathname !== path) return;
		const state = page.state;
		if (!state?.photoId && !lightboxState.isOpen && sidebarState.viewMode === 'date') {
			const month = path.match(/\/(\d{4})\/(0[1-9]|1[0-2])\/?$/);
			activeMonthId = month ? month[1] + '-' + month[2] : '';
			if (activeMonthId) sidebarState.setFilter(activeMonthId, clearMonthFilter);
			else sidebarState.clearFilter();
		}
		if (state?.photoId) {
			const index = filteredPhotos.findIndex((p) => p.filename === state.photoId);
			if (index >= 0) {
				if (!lightboxState.isOpen) {
					const photo = filteredPhotos[index];
					if (!photo || path !== resolve(getPhotoUrl(photo))) return;
					const thumbnail = getThumbnail(photo);
					const image = thumbnail?.querySelector('img');
					const preview = image?.naturalWidth ? image.currentSrc || image.src : undefined;
					runPhotoTransition(preview ? thumbnail : null, true, false, () => {
						focusTrigger = thumbnail ?? undefined;
						lightboxState.returnUrl = state.albumReturnUrl || getYearUrl(data.currentYear);
						lightboxState.open(filteredPhotos, index, preview);
						lightboxState.pageTitle = getPhotoPageTitle(photo);
					});
				} else {
					if (path !== resolve(getPhotoUrl(filteredPhotos[index]))) return;
					lightboxState.navigate(index);
					lightboxState.pageTitle = getPhotoPageTitle(filteredPhotos[index]);
				}
			}
		} else if (lightboxState.isOpen) {
			const photo = lightboxState.photos[lightboxState.currentIndex];
			runPhotoTransition(
				getThumbnail(photo),
				false,
				false,
				() => {
					lightboxState.close();
					restoreAlbumFocus(photo);
				},
				0,
				frame
			);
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
					photoId,
					albumReturnUrl: lightboxState.returnUrl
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
				trips,
				activeTrip,
				onSelectTrip: setTripFilter,
				activeMonthId,
				activeDevice,
				activeDeviceMonth,
				onSelectMonth: selectMonth,
				onSelectDevice: handleSelectDevice
			},
			'nav.album',
			ALBUM_MODES
		);

		if (data.activeMonthId) {
			activeMonthId = data.activeMonthId;
			sidebarState.setFilter(activeMonthId, clearMonthFilter);
		}
		sidebarState.onViewModeChange = () => {
			setTripFilter();
			if (activeMonthId) resetMonthUrl = true;
			activeMonthId = '';
			activeDevice = '';
			activeDeviceMonth = '';
			setDeviceFilter('');
		};
	});

	onDestroy(() => {
		photoTransition?.skip();
		if (sidebarListId) sidebarState.clearList(sidebarListId);
		if (headerNavId) headerState.clearMiddle(headerNavId);
		lightboxState.reset();
	});

	$effect(() => {
		if (sidebarListId) {
			sidebarState.updateList(sidebarListId, {
				yearGroups: data.yearGroups,
				trips,
				activeTrip,
				onSelectTrip: setTripFilter,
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
		activeTrip = '';
		untrack(() => {
			if (sidebarListId && sidebarState.currentListId === sidebarListId) {
				activeMonthId = data.activeMonthId;
				if (activeMonthId) sidebarState.setFilter(activeMonthId, clearMonthFilter);
				else sidebarState.clearFilter();
			}
		});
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
