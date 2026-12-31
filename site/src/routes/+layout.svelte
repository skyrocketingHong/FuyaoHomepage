<script lang="ts">
	/**
	 * 全局根布局组件
	 *
	 * 负责应用的基础骨架搭建，处理响应式导航、侧边栏、全局加载状态及 SEO 逻辑。
	 */
	import '$lib/styles/app.css';

	import {
		navItems,
		getBlogPageKind,
		getBackgroundPolicy,
		getContentScrollable
	} from '$lib/config/index';
	import { hasCategoryParent } from '$lib/utils/domain/blogRoute';
	import type { BackgroundMode } from '$lib/config/index';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { page, navigating } from '$app/state';
	import { backgroundState, layoutState, sidebarState, themeState } from '$lib/stores/app.svelte';
	import { backgroundInfoState, getBackgroundInfoSource } from '$lib/stores/backgroundInfo.svelte';
	import { t, locale } from '$lib/i18n/store';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { Temporal } from '$lib/utils/datetime/temporal';

	// 引入新的模块化组件
	import BackgroundLayer from '$lib/components/layout/background/BackgroundLayer.svelte';
	import BackgroundInfoOverlay from '$lib/components/layout/background/BackgroundInfoOverlay.svelte';
	import { registerBackgroundDetailTransition } from '$lib/components/layout/background/backgroundDetailTransition';
	import GlobalLoader from '$lib/components/layout/loader/GlobalLoader.svelte';
	import {
		hasSpaFallbackLoader,
		releaseSpaFallbackLoader
	} from '$lib/components/layout/loader/spaFallbackLoader';
	import LoadingSpinner from '$lib/components/ui/feedback/LoadingSpinner.svelte';

	import MobileBottomDock from '$lib/components/layout/nav/MobileBottomDock.svelte';
	import MobileDrawer from '$lib/components/layout/header/drawer/Drawer.svelte';
	import Sidebar from '$lib/components/layout/sidebar/Sidebar.svelte';
	import Header from '$lib/components/layout/header/Header.svelte';
	import HeaderChrome from '$lib/components/layout/header/HeaderChrome.svelte';
	import MainContent from '$lib/components/layout/content/MainContent.svelte';
	import SeoHead from '$lib/components/seo/SeoHead.svelte';
	import PhotoLightbox from '$lib/components/albums/PhotoLightbox.svelte';
	import { lightboxState } from '$lib/stores/lightbox.svelte';

	let { children, data } = $props();
	registerBackgroundDetailTransition();

	// Offline links must use the cached HTML instead of re-running route loaders.
	beforeNavigate(({ to, type, cancel }) => {
		if (
			!to?.route.id ||
			!['link', 'goto'].includes(type) ||
			navigator.onLine ||
			!navigator.serviceWorker?.controller ||
			to.url.pathname === location.pathname
		)
			return;
		cancel();
		location.assign(to.url.href);
	});

	afterNavigate(({ type, to }) => {
		if (
			!to?.url ||
			!navigator.serviceWorker ||
			!navigator.onLine ||
			(type === 'enter' && navigator.serviceWorker.controller)
		)
			return;
		void navigator.serviceWorker.ready.then((registration) => {
			registration.active?.postMessage({ type: 'visit', path: to.url.pathname + to.url.search });
		});
	});

	// 派生当前页面标题
	let currentNavItem = $derived(
		navItems.find((item) => {
			if (item.href === '/') return page.url.pathname === '/';
			return page.url.pathname.startsWith(item.href);
		})
	);
	// Reserve route-owned controls before their interactive components register.
	let headerSlots = $derived.by(() => {
		const kind = getBlogPageKind(page.data, page.route.id);
		const blog = !!kind && kind !== 'blog-search';
		const footprint = page.route.id === '/footprint';
		const album = page.data.albumIndex;
		const back =
			kind === 'blog-search' ||
			kind === 'blog-article' ||
			hasCategoryParent(page.data.blogCategory ?? '', page.data.categories ?? []);
		return {
			blog,
			footprint,
			back,
			drawer:
				footprint ||
				!!album ||
				(blog && (kind !== 'blog-article' || !!page.data.article?.toc.length)),
			middle: blog || page.route.id === '/friends' || (album?.years.length ?? 0) > 1
		};
	});
	let isHeaderExtended = $derived(headerSlots.middle || headerSlots.back);
	let pageLabelKey = $derived(currentNavItem?.i18nKey ?? 'nav.home');
	let pageLabel = $derived($t(pageLabelKey));

	$effect(() => {
		document.documentElement.toggleAttribute('data-sidebar-pane', sidebarState.paneOpen);
	});

	afterNavigate(() => {
		sidebarState.peek = false;
		sidebarState.paneOpen = false;
	});

	// 从当前导航项派生 SEO 数据
	let seoTitle = $derived(currentNavItem?.seo?.title ?? pageLabel);
	let seoDescription = $derived(currentNavItem?.seo?.description);
	let seoKeywords = $derived(currentNavItem?.seo?.keywords);

	// 灯箱打开时覆盖标题
	let effectiveTitle = $derived(
		lightboxState.isOpen && lightboxState.pageTitle ? lightboxState.pageTitle : seoTitle
	);

	// 只有当图片加载完成时才显示内容
	let showContent = $derived(backgroundState.isLoaded);
	let spaFallbackLoaderActive = $state(hasSpaFallbackLoader());

	$effect(() => {
		if (spaFallbackLoaderActive && showContent) {
			void releaseSpaFallbackLoader().then(() => {
				spaFallbackLoaderActive = false;
			});
		}
	});

	// 决定是否渲染布局层级的 SEO 标签。
	// 博客子页面（文章及特定分类）会自行处理 SEO，因此在此跳过。
	// 布局 SEO 仅应用于：
	// 1. 非博客页面（如首页、足迹等）
	// 2. 博客根路径 /blog 首页
	let shouldRenderLayoutSeo = $derived(
		!page.url.pathname.startsWith('/blog/') || page.url.pathname === '/blog/'
	);

	// 路由背景策略：背景模式 + 是否允许用户切换 (集中自 config)
	// 足迹页 none、博客列表 newsroom 与文章页 solid 属于语义背景，不允许用户偏好覆盖
	let backgroundPolicy = $derived(getBackgroundPolicy(page.url.pathname, page.data, page.route.id));
	// 最终背景模式：普通页面允许用户偏好覆盖，语义背景不覆盖
	let backgroundMode = $derived<BackgroundMode>(
		backgroundPolicy.switchable ? backgroundState.userPreference : backgroundPolicy.mode
	);
	$effect(() => {
		const mode = lightboxState.isOpen ? 'lightbox' : backgroundMode;
		const dark =
			mode === 'solid' || mode === 'newsroom' || mode === 'lightbox' ? '#000000' : '#020618';
		const light = mode === 'newsroom' ? '#f5f5f7' : mode === 'lightbox' ? '#000000' : '#ffffff';
		const [night, day] = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
		if (!night || !day) return;
		night.content = themeState.preference === 'light' ? light : dark;
		night.media = themeState.preference === 'system' ? '(prefers-color-scheme: dark)' : 'all';
		day.content = light;
		day.media = themeState.preference === 'system' ? '(prefers-color-scheme: light)' : 'not all';
	});

	let backgroundSwitchable = $derived(backgroundPolicy.switchable);

	// 独立背景信息路由直接驱动全屏信息视图，离开该路由即关闭
	$effect(() => {
		const source = getBackgroundInfoSource(page.url.pathname);
		if (source) backgroundInfoState.open(source);
		else backgroundInfoState.close();
	});

	// MainContent 依据手机文档或宽屏容器的滚动位置更新顶栏。
	let headerObscured = $state(false);

	// 内容滚动模式由路由配置派生，是滚动状态的唯一来源
	let contentScrollable = $derived(getContentScrollable(page.url.pathname));

	$effect(() => {
		document.documentElement.lang = $locale;
	});

	// List ownership must not depend on a hidden desktop sidebar being mounted.
	$effect(() => {
		if (sidebarState.isListPinned) return;
		if ((!currentNavItem?.hasSidebarList || !headerSlots.drawer) && sidebarState.listComponent) {
			sidebarState.clearList();
		}
	});

	onMount(() => {
		const phone = matchMedia('(width < 768px)');
		const narrow = matchMedia('(width < 840px)');
		sidebarState.folded = document.documentElement.hasAttribute('data-sidebar-folded');
		function syncViewport() {
			if (!phone.matches && sidebarState.isMobileDrawerOpen) sidebarState.dismissList();
			sidebarState.phone = phone.matches;
			sidebarState.narrow = narrow.matches;
			sidebarState.peek = false;
			sidebarState.paneOpen = false;
		}
		syncViewport();
		phone.addEventListener('change', syncViewport);
		narrow.addEventListener('change', syncViewport);
		return () => {
			phone.removeEventListener('change', syncViewport);
			narrow.removeEventListener('change', syncViewport);
		};
	});

	onMount(() => {
		locale.init();
		// iOS Safari may suppress :active without a touch listener. Pointer cancellation
		// also clears the press when a tap becomes a scroll on other touch browsers.
		const touches = new AbortController();
		const options = { passive: true, capture: true, signal: touches.signal };
		let pressed: Element | null = null;
		function clearPress() {
			pressed?.removeAttribute('data-touch-pressed');
			pressed = null;
		}
		document.addEventListener('touchstart', () => {}, options);
		document.addEventListener(
			'pointerdown',
			(event) => {
				if (!event.isPrimary || event.pointerType === 'mouse') return;
				clearPress();
				if (event.target instanceof Element) {
					pressed = event.target.closest('button:enabled,a[href],[role="button"],summary');
					pressed?.setAttribute('data-touch-pressed', '');
				}
			},
			options
		);
		for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
			document.addEventListener(type, clearPress, options);
		window.addEventListener('blur', clearPress, options);

		let currentReleaseId = '';
		let checking = false;
		let stopped = false;

		async function checkRelease() {
			if (checking || stopped || document.visibilityState === 'hidden') return;
			checking = true;
			try {
				const response = await fetch(
					`/release.json?check=${Temporal.Now.instant().epochMilliseconds}`,
					{
						cache: 'no-store'
					}
				);
				if (!response.ok) return;
				const release = (await response.json()) as { releaseId?: string };
				if (!release.releaseId) return;
				if (currentReleaseId && currentReleaseId !== release.releaseId) {
					stopped = true;
					window.location.reload();
					return;
				}
				currentReleaseId = release.releaseId;
			} catch {
				// 网络不可用时保留当前页面，下次轮询或重新回到前台时继续检查。
			} finally {
				checking = false;
			}
		}

		void checkRelease();
		const interval = window.setInterval(checkRelease, 30_000);
		const handleVisibilityChange = () => void checkRelease();
		document.addEventListener('visibilitychange', handleVisibilityChange);
		return () => {
			touches.abort();
			clearPress();
			stopped = true;
			window.clearInterval(interval);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
		};
	});

	function handleLightboxClose(velocity?: number, keyboard?: boolean) {
		if (lightboxState.onClose) lightboxState.onClose(velocity, keyboard);
		else lightboxState.close();
	}

	function handleLightboxNavigate(index: number) {
		if (lightboxState.onNavigate) lightboxState.onNavigate(index);
		else lightboxState.navigate(index);
	}
</script>

<svelte:head>
	{#if backgroundMode === 'mosaic' || page.route.id === '/background/mtr'}
		<link
			rel="preload"
			href="/fonts/MTRSung.woff2"
			as="font"
			type="font/woff2"
			crossorigin="anonymous"
		/>
	{/if}
</svelte:head>

{#if shouldRenderLayoutSeo}
	<SeoHead title={effectiveTitle} description={seoDescription} keywords={seoKeywords} />
{/if}

<!-- 加载屏幕：在背景图片未加载时显示 -->
{#if !spaFallbackLoaderActive}
	<GlobalLoader {showContent} />
{/if}

<!-- 全局背景层 -->
<BackgroundLayer spotlightUrl={data.appConfig?.wallpaper?.default ?? ''} mode={backgroundMode} />

<div
	class="background-ui-shell pointer-events-none min-h-screen font-sans transition-[color,opacity] duration-200 {backgroundState.component ||
	backgroundMode === 'image'
		? backgroundState.uiTheme === 'light'
			? 'text-black'
			: 'text-white'
		: 'text-foreground'} {backgroundInfoState.isOpen ? 'opacity-0' : 'opacity-100'}"
	style:transition-delay={backgroundInfoState.isOpen ? '0ms' : '180ms'}
	inert={backgroundInfoState.isOpen || lightboxState.isOpen}
	aria-hidden={backgroundInfoState.isOpen || lightboxState.isOpen ? 'true' : undefined}
>
	<!-- 移动端：固定底部 Dock (Tab Bar + 底部信息区)，灯箱打开时整体卸载 -->
	{#if sidebarState.phone !== false && !lightboxState.isOpen && !backgroundInfoState.isOpen}
		<MobileBottomDock />
	{/if}

	<!-- 主布局容器：统一管理移动端和桌面端结构 -->
	<div class="site-frame flex h-screen w-full overflow-hidden">
		<!-- PC/平板：左侧侧边栏 (仅在桌面端显示)，贴边一体化布局 -->
		<div
			data-sidebar-slot
			class="z-controls relative hidden h-full w-[var(--layout-sidebar-width)] shrink-0 md:block"
		>
			{#if sidebarState.phone !== true && !backgroundInfoState.isOpen}<Sidebar />{/if}
		</div>

		<!-- 内容区域容器：覆盖全屏 (移动端) 或 右侧区域 (桌面端) -->
		<div
			data-content-column
			class={layoutState.isContentTransparent
				? 'pointer-events-none relative flex h-full min-w-0 flex-1 flex-col overflow-hidden'
				: 'pointer-events-auto relative flex h-full min-w-0 flex-1 flex-col overflow-hidden'}
		>
			<!-- 顶栏连续 chrome 背景层：位于滚动容器之外，仅在内容进入 Header 后方时显示 -->
			<HeaderChrome {isHeaderExtended} visible={headerObscured} />

			<!-- 头部栏：统一管理，适配移动端和桌面端 -->
			<div class="header-frame z-controls absolute inset-x-0 top-0">
				<Header
					{pageLabel}
					{pageLabelKey}
					{headerSlots}
					{backgroundSwitchable}
					class="pointer-events-auto relative flex items-center justify-between p-2 lg:p-4"
				/>
			</div>

			<!-- 可滚动的内容区域：统一实例，内部处理响应式差异 -->
			<!-- 避免了 resize 时组件的卸载和重新挂载 -->
			<MainContent
				{isHeaderExtended}
				pathname={page.url.pathname}
				scrollable={contentScrollable}
				bind:headerObscured
			>
				{@render children()}
				<!-- 底部占位：移动端为固定 Dock 净空 (--mobile-dock-clearance = Tab 高度 + 间距 + 信息区高度 + 安全区 + 16px 正文净空)，
				     桌面端固定 16px；仅可滚动页面在正文末尾保留净空 -->
				{#if contentScrollable}
					<div
						data-main-content-spacer
						class="h-[var(--mobile-dock-clearance)] w-full shrink-0 md:h-4"
					></div>
				{/if}
			</MainContent>
		</div>
	</div>
</div>

<!-- 全局加载指示：仅无底色 spinner，不覆盖内容、不绘制半透明背景层 -->
{#if navigating.to && !backgroundInfoState.isOpen}
	<div
		class="z-mask pointer-events-none fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
		transition:fade={{ duration: 300 }}
	>
		<LoadingSpinner size="lg" />
	</div>
{/if}

<!-- 全局移动端抽屉 -->
{#if sidebarState.phone && !lightboxState.isOpen}
	<MobileDrawer />
{/if}

<!-- 灯箱：在布局层级渲染，避免被侧边栏 stacking context 遮挡 -->
{#if lightboxState.isOpen}
	<PhotoLightbox
		photos={lightboxState.photos}
		currentIndex={lightboxState.currentIndex}
		preview={lightboxState.preview}
		onClose={handleLightboxClose}
		onNavigate={handleLightboxNavigate}
	/>
{/if}

{#if backgroundInfoState.isOpen}
	<BackgroundInfoOverlay />
{/if}

<style>
	@media (prefers-reduced-motion: reduce) {
		.background-ui-shell {
			transition: none !important;
		}
	}
</style>
