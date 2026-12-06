<script lang="ts">
	/**
	 * 移动端悬浮导航胶囊组件
	 *
	 * 仅包含导航项目的独立悬浮圆角玻璃胶囊，作为 MobileBottomDock 的子元素渲染，
	 * 不再自行承担固定定位（由 Dock 统一编排 Tab Bar + 间距 + 底部信息区 + 安全区）。
	 *
	 * - 材质：整个胶囊仅一层 LiquidGlass variant="chrome" + 一次 liveBackdrop 实时模糊，
	 *   局部饱和度降至 0.9（由 .mobile-dock-capsule 覆盖 --glass-saturation），
	 *   避免放大马赛克背景产生浑浊黄色玻璃；与底部版权胶囊共用 --glass-surface、
	 *   --glass-chrome-blur、圆角、单层边缘高光和环境阴影
	 * - 边界：只保留一层 1px 半透明高光边，顶部高光合并在同一边界层；
	 *   投影为向下扩散的柔和阴影 (0 10px 30px, 黑色约 18%)
	 * - 导航项：首页、足迹、博客、相册、打钱、友链恒为六项等宽直达链接，不折叠、不横向滚动；
	 *   存在注入列表时追加一个列表 Tab，复用全局 MobileDrawer
	 * - 激活底板相对单个等分区域四边统一内缩 4px，仅使用低透明度主题色填充；
	 *   未激活项降低前景色透明度，激活项使用主题色并提高字重
	 * - 320px 等窄屏仅收紧项目内部水平留白并将文字缩至 10px，不删除、不隐藏或换行
	 */
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { navItems } from '$lib/config/index';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { isActiveRoute } from '$lib/utils/domain/nav';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { t, locale } from '$lib/i18n/store';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';
	import Menu from 'lucide-svelte/icons/menu';
	import { tick } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';

	let activeHref = $derived(
		navItems.find((item) => isActiveRoute(page.url.pathname, item.href))?.href
	);
	let grid = $state<HTMLDivElement>();
	let hasList = $derived(Boolean(sidebarState.listComponent));
	let lastList: boolean | undefined;
	let revision = 0;
	let duration = $state(420);
	let motions: Animation[] = [];

	function stopMotion() {
		for (const motion of motions) motion.cancel();
		motions = [];
	}

	$effect.pre(() => {
		const layout = grid;
		const next = hasList;
		const reduced = prefersReducedMotion.current;
		if (reduced) stopMotion();
		if (!layout) return;
		const previous = lastList;
		lastList = next;
		if (previous === undefined || next === previous) return;
		const current = ++revision;
		duration = document.activeElement?.matches(':focus-visible') ? 200 : 420;
		const returnFocus = !next && layout.querySelector('[data-nav-drawer]:focus-within');
		const width = layout.getBoundingClientRect().width;
		const positions =
			reduced || !width
				? []
				: Array.from(layout.querySelectorAll<HTMLElement>('[data-nav-label-motion]')).map(
						(node) => ({ node, left: node.getBoundingClientRect().left })
					);
		stopMotion();
		void tick().then(() => {
			if (current !== revision || !layout.isConnected) return;
			if (returnFocus)
				layout.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
			if (prefersReducedMotion.current || width !== layout.getBoundingClientRect().width) return;
			for (const { node, left } of positions) {
				const dx = left - node.getBoundingClientRect().left;
				if (!node.animate || Math.abs(dx) < 0.5) continue;
				const animation = node.animate([{ translate: `${dx}px` }, { translate: 'none' }], {
					duration,
					easing: 'ease-in-out'
				});
				motions.push(animation);
				const finish = () => (motions = motions.filter((motion) => motion !== animation));
				void animation.finished.then(finish, finish);
			}
		});
	});
</script>

<svelte:window onresize={stopMotion} />

<nav class="h-full w-full p-0">
	<LiquidGlass
		variant="chrome"
		chromeEdge="bottom"
		liveBackdrop
		showGloss={false}
		contentLayout="fill"
		contentClass="h-full w-full !p-0"
		class="mobile-dock-capsule pointer-events-auto h-[var(--mobile-nav-height)] w-full rounded-[var(--mobile-dock-capsule-radius)] !p-0 shadow-none"
	>
		<div
			bind:this={grid}
			data-nav-list-present={hasList}
			class="relative grid h-full w-full items-center p-0"
			style="grid-template-columns: repeat({navItems.length +
				(sidebarState.listComponent ? 1 : 0)}, minmax(0, 1fr))"
			style:--nav-list-cell={`${100 / (navItems.length + 1)}%`}
		>
			<span
				aria-hidden="true"
				class="mobile-nav-indicator mobile-nav-shared-indicator absolute"
				use:selectionIndicator={{
					key: `${activeHref}:${hasList}`,
					insetProperty: '--mobile-nav-indicator-inset',
					duration: 420,
					keyboardDuration: 200
				}}
				hidden
			></span>
			{#each navItems as item (item.href)}
				{@const active = isActiveRoute(page.url.pathname, item.href)}
				<a
					href={resolve(item.href as '/')}
					aria-current={active ? 'page' : undefined}
					data-main-navigation="mobile"
					data-selection-option
					data-selection-active={active ? '' : undefined}
					class="mobile-nav-item group relative flex h-full w-full max-w-full min-w-0 flex-col items-center justify-center gap-[2px] rounded-[20px] transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary/60 {active
						? 'font-semibold text-[var(--theme-color)]'
						: 'text-[color-mix(in_oklab,var(--foreground)_62%,transparent)]'}"
				>
					{#if active}
						<span
							aria-hidden="true"
							data-selection-fallback
							class="mobile-nav-indicator z-deep absolute"
						></span>
					{/if}

					<span
						data-nav-label-motion
						class="z-content pointer-events-none relative flex max-w-full min-w-0 flex-col items-center gap-[2px] transition-transform duration-200 motion-safe:group-active:scale-[0.97]"
					>
						<item.icon class="z-content size-[22px] shrink-0" strokeWidth={active ? 2.25 : 2} />

						<span class="mobile-nav-label z-content min-w-0 overflow-hidden">
							<Crossfade key={$locale} inline class="inline-grid max-w-full">
								<span>{$t(item.i18nKey)}</span>
							</Crossfade>
						</span>
					</span>
				</a>
			{/each}

			{#if sidebarState.listComponent}
				<button
					type="button"
					data-nav-drawer
					onclick={(event) =>
						sidebarState.toggleMobileDrawer(event.currentTarget, event.detail === 0)}
					class="mobile-nav-item group relative flex h-full w-full max-w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-[2px] rounded-[20px] text-[color-mix(in_oklab,var(--foreground)_62%,transparent)] transition-colors duration-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary/60 {sidebarState.isMobileDrawerOpen
						? 'font-semibold text-[var(--theme-color)]'
						: ''}"
					title={$t('nav.list')}
					aria-label={$t('nav.list')}
					aria-haspopup="dialog"
					aria-expanded={sidebarState.isMobileDrawerOpen}
					in:fade={{
						delay: prefersReducedMotion.current ? 0 : duration / 2,
						duration: prefersReducedMotion.current ? 150 : duration / 2
					}}
					out:fade={{ duration: prefersReducedMotion.current ? 150 : duration * 0.3 }}
					onintrostart={(event) => (event.currentTarget.inert = false)}
					onoutrostart={(event) => (event.currentTarget.inert = true)}
				>
					<span
						aria-hidden="true"
						class="mobile-nav-indicator z-deep absolute transition-opacity duration-150"
						class:opacity-0={!sidebarState.isMobileDrawerOpen}
					></span>
					<span
						class="z-content pointer-events-none relative flex max-w-full min-w-0 flex-col items-center gap-[2px] transition-transform duration-200 motion-safe:group-active:scale-[0.97]"
					>
						<Menu class="z-content size-[22px] shrink-0" />
						<span class="mobile-nav-label z-content min-w-0 overflow-hidden">
							<Crossfade key={$locale} inline class="inline-grid max-w-full">
								<span>{$t('nav.list')}</span>
							</Crossfade>
						</span>
					</span>
				</button>
			{/if}
		</div>
	</LiquidGlass>
</nav>

<style>
	[data-nav-list-present='false'] [data-nav-drawer] {
		position: absolute;
		inset: 0 0 0 auto;
		width: var(--nav-list-cell);
		pointer-events: none;
	}
</style>
