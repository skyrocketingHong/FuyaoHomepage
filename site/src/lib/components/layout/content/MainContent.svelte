<script lang="ts">
	/**
	 * 主内容区域组件
	 *
	 * 负责渲染页面的主要内容，处理滚动位置恢复和页面切换动画。
	 * 顶部内边距统一由 token 计算：Header 高度 + Header-Content 间距 (移动端 12px / 桌面端 16px)，
	 * 普通 Header、扩展 Header 及桌面端共用同一计算规则。
	 * 通过 bindable 的 headerObscured 向根布局暴露“内容已进入 Header 后方”的状态：
	 * 手机跟随文档，宽屏跟随内部滚动容器，滚动阈值等于 Header-Content 间距。
	 * 底部边缘渐隐在本实例局部关闭 (fadeEndSize=0)：正文滚动到底后保持完整不透明；
	 * 顶部渐隐、共享 FadeEdge/ScrollContainer 默认行为及其他实例均不受影响。
	 * 当后代包含 StatusState viewport 数据标记时，使用 :has() 声明式关闭本实例滚动、
	 * 移除渐隐并隐藏布局底部占位，不恢复页面生命周期维护全局滚动状态的旧方案。
	 * 固定视口支付页通过 data-payment-page 仅放开垂直视觉溢出，使 Pass 表面可延伸到
	 * 固定 Dock 后方；最外层应用框架继续裁定视口边界，因此不会产生页面滚动。
	 *
	 * @prop children - Svelte Snippet 页面内容
	 * @prop pathname - 当前页面路径 (用于触发切换动画的 key)
	 * @prop scrollable - 内容区域是否可滚动 (由路由配置派生)
	 * @prop headerObscured - (bindable) 内容是否已滚动进入 Header 后方
	 * @prop class - 额外的 CSS 类名
	 */
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import { layoutState, headerState } from '$lib/stores/app.svelte';
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils/index';
	import { followPage, pageScroller } from '$lib/utils/effect/pageScroll';
	import { backgroundInfoState, isBackgroundInfoPath } from '$lib/stores/backgroundInfo.svelte';
	import { beforeNavigate, afterNavigate, onNavigate } from '$app/navigation';
	import { navItems } from '$lib/config/index';
	import { isActiveRoute } from '$lib/utils/domain/nav';
	import { prefersReducedMotion } from 'svelte/motion';
	import { onMount, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import type { OnNavigate } from '@sveltejs/kit';
	import { registerBlogListTransition } from '$lib/components/blog/listTransition';
	import { animateHeaderReflow } from '$lib/utils/effect/headerReflow.svelte';

	registerBlogListTransition();

	let {
		children,
		pathname,
		scrollable,
		headerObscured = $bindable(false),
		class: className = ''
	} = $props<{
		children: Snippet;
		pathname: string;
		scrollable: boolean;
		headerObscured?: boolean;
		class?: string;
	}>();

	let isScrollable = $derived(scrollable);
	// 自动检测 Header 是否处于扩展模式 (即存在中间组件 - CategoryNav)
	let isHeaderExtended = $derived(!!headerState.middle.component);
	let mainContentTopInset = $derived(
		isHeaderExtended
			? 'calc(var(--header-height-extended) + var(--header-content-gap))'
			: 'calc(var(--header-height) + var(--header-content-gap))'
	);

	let hasScrollTop = $state(false);
	let hasScrollBottom = $state(false);
	let scrollRef = $state<HTMLElement>();
	let contentRef = $state<HTMLElement>();
	animateHeaderReflow(
		() => isHeaderExtended,
		() => contentRef,
		(node, presented) => {
			const top = scrollRef ? parseFloat(getComputedStyle(scrollRef).paddingTop) : 0;
			const transform = presented ? getComputedStyle(node).transform : 'none';
			return top + (transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).f);
		},
		(before, after) =>
			Math.abs(before - after) < 0.5 ? undefined : `translateY(${before - after}px)`,
		true
	);
	let routeFade = $state(300);
	let activeTransition: ViewTransition | undefined;
	let searchOrigin: string | undefined;
	let searchFocus: (() => void) | undefined;
	let clearSearchMotion: (() => void) | undefined;
	let mainNavigation:
		| {
				path: string;
				surface: 'mobile' | 'desktop';
				returnHref?: string;
		  }
		| undefined;

	import { SvelteMap } from 'svelte/reactivity';
	// 存储滚动位置的 Map: pathname -> scrollTop
	let scrollPositions = new SvelteMap<string, number>();

	/** 读取 --header-content-gap token 的当前像素值，作为 Chrome 显隐阈值 (随断点变化) */
	function getHeaderGapPx(): number {
		if (!scrollRef) return 0;
		const raw = getComputedStyle(scrollRef).getPropertyValue('--header-content-gap');
		const parsed = Number.parseFloat(raw);
		return Number.isFinite(parsed) ? parsed : 0;
	}

	/** 首个内容顶部到达 Header 底边 (滚动距离 >= Header-Content 间距) 时视为遮挡 */
	function updateHeaderObscured() {
		headerObscured =
			!!scrollRef && isScrollable && (pageScroller(scrollRef)?.scrollTop ?? 0) >= getHeaderGapPx();
	}

	// 主滚动源由同一断点切换，桌面继续使用原容器。
	$effect(() => {
		const el = scrollRef;
		if (!el || !isScrollable) {
			headerObscured = false;
			return;
		}
		const scroll = followPage(el);
		updateHeaderObscured();
		window.addEventListener('scroll', updateHeaderObscured, { passive: true });
		el.addEventListener('scroll', updateHeaderObscured, { passive: true });
		const ro = new ResizeObserver(updateHeaderObscured);
		ro.observe(el);
		return () => {
			scroll.destroy();
			window.removeEventListener('scroll', updateHeaderObscured);
			el.removeEventListener('scroll', updateHeaderObscured);
			ro.disconnect();
		};
	});

	// 页面切换后重新计算 (滚动位置恢复/重置会触发 scroll 事件，这里兜底一次)
	$effect(() => {
		void pathname;
		updateHeaderObscured();
	});

	beforeNavigate(() => {
		if (scrollRef && isScrollable) {
			scrollPositions.set(pathname, pageScroller(scrollRef)?.scrollTop ?? 0);
		}
	});

	onMount(() => {
		const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
		const stopTransition = () => activeTransition?.skipTransition();
		window.addEventListener('resize', stopTransition);
		motionPreference.addEventListener('change', stopTransition);
		return () => {
			stopTransition();
			window.removeEventListener('resize', stopTransition);
			motionPreference.removeEventListener('change', stopTransition);
		};
	});

	onNavigate((navigation) => {
		activeTransition?.skipTransition();
		activeTransition = undefined;
		clearSearchMotion?.();
		searchFocus = undefined;
		delete document.documentElement.dataset.mainNavigationMotion;
		document.documentElement.style.removeProperty('--main-navigation-duration');
		mainNavigation = undefined;
		routeFade = 300;

		const from = navigation.from?.url;
		const to = navigation.to?.url;
		if (!from || !to || to.hash || from.pathname === to.pathname) return;
		const searchPath = resolve('/blog/search/');
		const address = (url: URL) => url.pathname + url.search;
		const searchTrigger = '.blog-search-trigger';
		const searchField = '[data-blog-search-field]';
		const openingSearch = to.pathname === searchPath && from.pathname.startsWith(resolve('/blog/'));
		const closingSearch =
			from.pathname === searchPath &&
			navigation.type === 'popstate' &&
			address(to) === searchOrigin;
		if (openingSearch || closingSearch) {
			const source = visibleSearchElement(openingSearch ? searchTrigger : searchField);
			if (openingSearch) searchOrigin = source ? address(from) : undefined;
			if (source) {
				const destination = openingSearch ? searchField : searchTrigger;
				searchFocus = () => {
					const target = visibleSearchElement(destination);
					(openingSearch ? target?.querySelector('input') : target)?.focus({ preventScroll: true });
				};
				routeFade = prefersReducedMotion.current ? 150 : 0;
				if (!prefersReducedMotion.current && typeof document.startViewTransition === 'function') {
					return transitionBlogSearch(navigation, source, destination, openingSearch);
				}
			}
			return;
		}

		const fromIndex = navItems.findIndex((item) => isActiveRoute(from.pathname, item.href));
		const toIndex = navItems.findIndex((item) => isActiveRoute(to.pathname, item.href));
		if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;

		const mobile = matchMedia('(width < 768px)').matches;
		const surface = mobile ? 'mobile' : 'desktop';
		const link =
			navigation.type === 'link' && navigation.event.target instanceof Element
				? navigation.event.target.closest(`[data-main-navigation="${surface}"]`)
				: null;
		if (!link && navigation.type !== 'popstate') return;

		mainNavigation = {
			path: to.pathname,
			surface,
			returnHref:
				navigation.type === 'popstate' && navigation.delta < 0 ? navItems[toIndex].href : undefined
		};

		if (prefersReducedMotion.current) {
			routeFade = 150;
			return;
		}
		routeFade = 0;
		if (typeof document.startViewTransition !== 'function') return;

		const root = document.documentElement;
		const direction = toIndex > fromIndex ? 'next' : 'previous';
		root.dataset.mainNavigationMotion = `${surface}-${direction}`;
		root.style.setProperty(
			'--main-navigation-duration',
			navigation.type === 'link' && navigation.event.detail === 0
				? '120ms'
				: mobile
					? '180ms'
					: '120ms'
		);
		return new Promise<void>((commitNavigation) => {
			try {
				const transition = document.startViewTransition(async () => {
					commitNavigation();
					await navigation.complete;
					await tick();
				});
				activeTransition = transition;
				const clear = () => {
					if (activeTransition !== transition) return;
					activeTransition = undefined;
					delete root.dataset.mainNavigationMotion;
					root.style.removeProperty('--main-navigation-duration');
				};
				void transition.ready.catch(() => {});
				void transition.finished.then(clear, clear);
			} catch {
				delete root.dataset.mainNavigationMotion;
				root.style.removeProperty('--main-navigation-duration');
				commitNavigation();
			}
		});
	});

	function visibleSearchElement(selector: string) {
		return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
			(element) => element.getClientRects().length > 0 && !element.closest('[inert]')
		);
	}

	function transitionBlogSearch(
		navigation: OnNavigate,
		source: HTMLElement,
		destination: string,
		opening: boolean
	) {
		const root = document.documentElement;
		const names = new SvelteMap<HTMLElement | SVGElement, string>();
		function name(element: HTMLElement | SVGElement | null | undefined, value: string) {
			if (!element || names.has(element)) return;
			names.set(element, element.style.viewTransitionName);
			element.style.viewTransitionName = value;
		}
		function clearNames() {
			for (const [element, prior] of names) element.style.viewTransitionName = prior;
			names.clear();
		}
		const clear = () => {
			if (clearSearchMotion !== clear) return;
			clearNames();
			delete root.dataset.blogSearchMotion;
			root.style.removeProperty('--blog-search-duration');
			clearSearchMotion = undefined;
		};
		clearSearchMotion = clear;
		root.dataset.blogSearchMotion = opening ? 'open' : 'close';
		const keyboard = opening
			? source.matches(':focus-visible')
			: document.activeElement?.matches('.blog-search-return:focus-visible');
		root.style.setProperty(
			'--blog-search-duration',
			keyboard ? '240ms' : matchMedia('(width < 768px)').matches ? '480ms' : '320ms'
		);
		name(source, 'blog-search-field');
		name(source.querySelector('svg'), 'blog-search-icon');
		if (!opening) name(visibleSearchElement('.blog-search-return'), 'blog-search-return');

		return new Promise<void>((resume) => {
			try {
				const transition = document.startViewTransition(async () => {
					resume();
					await navigation.complete;
					await tick();
					if (clearSearchMotion !== clear) return;
					clearNames();
					const target = visibleSearchElement(destination);
					if (!target) {
						transition.skipTransition();
						return;
					}
					name(target, 'blog-search-field');
					name(target.querySelector('svg'), 'blog-search-icon');
					if (opening) name(visibleSearchElement('.blog-search-return'), 'blog-search-return');
				});
				activeTransition = transition;
				void transition.ready.catch(() => {});
				void transition.finished.then(clear, clear);
			} catch {
				clear();
				resume();
			}
		});
	}

	function focusMainNavigation() {
		if (!mainNavigation || mainNavigation.path !== pathname) return;
		const { surface, returnHref } = mainNavigation;
		mainNavigation = undefined;
		const returnLink = returnHref
			? Array.from(
					document.querySelectorAll<HTMLElement>(`[data-main-navigation="${surface}"]`)
				).find(
					(link) => new URL(link.getAttribute('href') ?? '', location.href).pathname === returnHref
				)
			: undefined;
		if (returnLink?.getClientRects().length) {
			returnLink.focus({ preventScroll: true });
			return;
		}

		if (document.activeElement && document.activeElement !== document.body) return;
		const visible = (selector: string) =>
			Array.from(contentRef?.querySelectorAll<HTMLElement>(selector) ?? []).find(
				(element) => element.getClientRects().length > 0 && !element.closest('[inert]')
			);
		const heading = visible('h1, h2');
		const target = heading ?? visible('button:not(:disabled), a[href], input:not(:disabled)');
		if (!target) return;
		if (heading && !heading.hasAttribute('tabindex')) {
			heading.setAttribute('tabindex', '-1');
			heading.addEventListener('blur', () => heading.removeAttribute('tabindex'), { once: true });
		}
		target.focus({ preventScroll: true });
	}

	afterNavigate(async ({ type, to, from }) => {
		await tick();
		if (!scrollRef || !isScrollable) {
			focusMainNavigation();
			return;
		}

		const returning =
			from?.url &&
			isBackgroundInfoPath(from.url.pathname) &&
			to &&
			to.url.pathname + to.url.search === backgroundInfoState.returnUrl;
		if (type !== 'enter' && to?.url && !isBackgroundInfoPath(to.url.pathname) && !to.url.hash) {
			const position =
				type === 'popstate' || returning ? (scrollPositions.get(to.url.pathname) ?? 0) : 0;
			const scroller = pageScroller(scrollRef);
			if (scroller === document.documentElement && position > 0)
				window.dispatchEvent(new Event('fuyao-section-jump'));
			scroller?.scrollTo({ top: position, behavior: 'instant' });
		}
		updateHeaderObscured();
		focusMainNavigation();
		searchFocus?.();
		searchFocus = undefined;
	});
</script>

<ScrollContainer
	class={cn(
		// 两者的基础样式 (使用响应式前缀区分)
		'main-content relative flex w-full flex-col',
		// 移动端特定: 100dvh, padding. 针对扩展头部动态调整顶部 padding.
		// 顶部内边距统一为 Header 高度 + Header-Content 间距 token，页面不得再单独补间距
		'h-[100dvh] px-[var(--content-inline-inset)]',
		isHeaderExtended
			? 'pt-[calc(var(--header-height-extended)+var(--header-content-gap))] lg:pt-[calc(var(--header-height)+var(--header-content-gap))]'
			: 'pt-[calc(var(--header-height)+var(--header-content-gap))]',
		// 桌面端特定: h-full (嵌套在受限容器中), 不同的 padding
		'lg:h-full lg:min-h-0 lg:pb-4',
		// 滚动状态样式
		isScrollable ? 'overflow-y-auto' : 'overflow-hidden',
		layoutState.isContentTransparent ? 'pointer-events-none' : 'pointer-events-auto',
		className
	)}
	style={`--main-content-top-inset: ${mainContentTopInset};`}
	enabled={isScrollable}
	fadeEndSize="0px"
	bind:hasScrollTop
	bind:hasScrollBottom
	bind:ref={scrollRef}
>
	<div
		bind:this={contentRef}
		class={cn('grid w-full', isScrollable ? 'min-h-full' : 'h-full min-h-0')}
	>
		<Crossfade
			key={pathname}
			duration={routeFade}
			skip={() =>
				Boolean(document.documentElement.dataset.blogArticleTransition) ||
				document.documentElement.hasAttribute('data-blog-list-motion')}
			class="size-full"
		>
			{@render children()}
		</Crossfade>
	</div>
</ScrollContainer>

<style>
	:global(.main-content:has([data-status-layout='viewport'])) {
		overflow-x: hidden !important;
		overflow-y: hidden !important;
		mask-image: none !important;
		-webkit-mask-image: none !important;
	}

	:global(.main-content:has([data-status-layout='viewport']) [data-main-content-spacer]) {
		display: none !important;
	}

	:global(.main-content:has([data-payment-page])) {
		overflow: visible !important;
		mask-image: none !important;
		-webkit-mask-image: none !important;
	}

	@media (min-width: 1024px) {
		:global(.main-content) {
			--main-content-top-inset: calc(var(--header-height) + var(--header-content-gap)) !important;
		}
	}
</style>
