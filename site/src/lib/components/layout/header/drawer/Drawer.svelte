<script lang="ts">
	/**
	 * 移动端列表抽屉组件
	 *
	 * 在移动端点击列表按钮时从顶部弹出的抽屉，用于显示侧边栏列表内容。
	 */
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { X } from 'lucide-svelte';
	import { t, locale } from '$lib/i18n/store'; // 添加翻译导入
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import SegmentedControl from '$lib/components/ui/display/SegmentedControl.svelte';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';
	import {
		anchoredPanel,
		handlePanelKeys,
		panelBackdrop,
		panelContents,
		prefersReducedPanelMotion
	} from '$lib/utils/effect/anchoredPanel';

	let panel = $state<HTMLDivElement>();
	let panelLayout = $state<HTMLDivElement>();
	let heading = $state<HTMLHeadingElement>();
	let moving = $state(false);
	let dragging = $state(false);
	let highlightedRow = $state.raw<HTMLElement | null>(null);
	let listViewport = $state<HTMLElement>();
	const clearHighlight = () => (highlightedRow = null);

	$effect(() => {
		const viewport = listViewport;
		if (!viewport) return;
		viewport.addEventListener('scroll', clearHighlight, { passive: true });
		return () => viewport.removeEventListener('scroll', clearHighlight);
	});

	function highlightRow(event: PointerEvent) {
		if (moving || dragging || (event.pointerType === 'touch' && event.buttons === 0)) return;
		const row = document
			.elementFromPoint(event.clientX, event.clientY)
			?.closest<HTMLElement>('.sidebar-item-inactive');
		highlightedRow =
			row && event.currentTarget instanceof HTMLElement && event.currentTarget.contains(row)
				? row
				: null;
	}

	let drag: {
		id: number;
		startY: number;
		distance: number;
		maxDistance: number;
		lastTime: number;
		velocity: number;
	} | null = null;
	let dragHold: Animation | undefined;
	let settle: Animation | undefined;

	function close() {
		if (drag) endDrag();
		sidebarState.closeMobileDrawer();
	}

	function onIntroStart() {
		moving = !prefersReducedPanelMotion();
		if (sidebarState.isMobileDrawerOpen) heading?.focus({ preventScroll: true });
	}

	function onOutroStart() {
		clearHighlight();
		moving = !prefersReducedPanelMotion();
		if (drag) endDrag();
		if (!sidebarState.isMobileDrawerOpen) {
			sidebarState.mobileDrawerTrigger?.focus({ preventScroll: true });
		}
	}

	function onOutroEnd() {
		if (sidebarState.isMobileDrawerOpen) return;
		sidebarState.mobileDrawerTrigger = null;
		sidebarState.mobileDrawerAnchor = null;
	}

	function getAnchor() {
		if (sidebarState.isMobileDrawerOpen) return sidebarState.mobileDrawerAnchor;
		return sidebarState.mobileDrawerTrigger?.getBoundingClientRect() ?? null;
	}

	function startDrag(event: PointerEvent) {
		if (
			event.pointerType !== 'touch' ||
			drag ||
			!panel ||
			prefersReducedPanelMotion() ||
			(event.target instanceof Element && event.target.closest('button, a, input'))
		)
			return;
		const style = getComputedStyle(panel);
		const dragOffset = parseFloat(style.translate.split(' ')[1]) || 0;
		panel.style.translate = style.translate;
		panel.style.scale = style.scale;
		settle?.cancel();
		const layout = panelLayout?.getBoundingClientRect();
		const viewportBottom = window.visualViewport
			? window.visualViewport.height + window.visualViewport.offsetTop
			: window.innerHeight;
		drag = {
			id: event.pointerId,
			startY: event.clientY - dragOffset,
			distance: dragOffset,
			maxDistance: Math.max(0, viewportBottom - (layout?.top ?? 0) - 0.82 * (layout?.height ?? 0)),
			lastTime: event.timeStamp,
			velocity: 0
		};
		dragHold = panel.getAnimations().find((animation) => animation.playState === 'running');
		dragHold?.pause();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function moveDrag(event: PointerEvent) {
		if (!panel || !drag || drag.id !== event.pointerId) return;
		const raw = Math.max(0, event.clientY - drag.startY);
		const edge = Math.min(32, drag.maxDistance);
		const limit = drag.maxDistance - edge;
		const dy =
			edge && raw > limit
				? limit + edge * (1 - Math.exp(-(raw - limit) / edge))
				: Math.min(raw, limit);
		const size = 1 - 0.18 * Math.min(1, dy / 96);
		dragging = dy !== 0;
		panel.style.translate = `0 ${dy}px`;
		panel.style.scale = String(size);
		drag.velocity = (dy - drag.distance) / Math.max(1, event.timeStamp - drag.lastTime);
		drag.distance = dy;
		drag.lastTime = event.timeStamp;
	}

	function endDrag(event?: PointerEvent) {
		if (!panel || !drag || (event && drag.id !== event.pointerId)) return;
		const { distance, lastTime, velocity } = drag;
		drag = null;
		const released = event?.type === 'pointerup';
		const speed = released && event.timeStamp - lastTime <= 70 ? velocity : 0;
		const shouldClose = released && distance + speed * 90 > 64;
		const current = { translate: panel.style.translate, scale: panel.style.scale };
		panel.style.translate = '';
		panel.style.scale = '';
		if (distance) {
			const duration = shouldClose ? sidebarState.mobileDrawerDuration : 200;
			const anchorTop = sidebarState.mobileDrawerTrigger?.getBoundingClientRect().top ?? 0;
			const panelTop = panelLayout?.getBoundingClientRect().top ?? 0;
			const panelSpeed = shouldClose ? ((anchorTop - panelTop) * 0.72) / (duration * 0.32) : 0;
			const control = Math.max(
				-0.3,
				Math.min(0.95, ((panelSpeed - speed) * duration * 0.32) / distance)
			);
			const animation = panel.animate([current, { translate: 'none', scale: 'none' }], {
				duration,
				easing: `cubic-bezier(.32,${control},.25,1)`
			});
			settle = animation;
			void animation.finished.then(
				() => {
					if (settle === animation) dragging = false;
				},
				() => {}
			);
		} else {
			dragging = false;
		}
		dragHold?.play();
		dragHold = undefined;
		if (shouldClose) sidebarState.closeMobileDrawer();
	}
</script>

<div class="z-modal pointer-events-none fixed inset-0 md:hidden">
	{#if sidebarState.isMobileDrawerOpen && sidebarState.listComponent}
		<!-- 背景遮罩 -->
		<button
			type="button"
			class="pointer-events-auto absolute inset-0 cursor-pointer bg-background/60 backdrop-blur-sm inert:pointer-events-none"
			onclick={close}
			aria-label={$t('common.close')}
			tabindex="-1"
			transition:panelBackdrop={{ duration: sidebarState.mobileDrawerDuration }}
		></button>

		<!-- 抽屉内容 -->
		<div bind:this={panelLayout} class="absolute inset-x-0 top-0 max-h-[80vh] w-full">
			<div
				bind:this={panel}
				class="drawer-panel content-corners pointer-events-auto relative max-h-[80vh] w-full overflow-hidden rounded-b-2xl inert:pointer-events-none"
				class:moving
				class:dragging
				role="dialog"
				tabindex="-1"
				aria-modal="true"
				aria-label={$t(sidebarState.listTitle || 'nav.list')}
				onkeydown={(event) => handlePanelKeys(event, close)}
				transition:anchoredPanel={{
					anchor: getAnchor(),
					duration: sidebarState.mobileDrawerDuration,
					fromRadius: (sidebarState.mobileDrawerAnchor?.height ?? 0) / 2,
					layout: panelLayout
				}}
				onintrostart={onIntroStart}
				onintroend={() => (moving = false)}
				onoutrostart={onOutroStart}
				onoutroend={onOutroEnd}
			>
				<!-- 贴边背景沿用抽屉在当前动效帧的轮廓。 -->
				<div class="relative h-full max-h-[80vh] w-full rounded-[inherit]">
					<LiquidGlass
						variant="panel"
						contentCorners
						gpuBlur={false}
						class="absolute inset-0 h-full w-full rounded-[inherit] border-b border-border"
					>
						<!-- 空子元素仅用于视觉效果 -->
						<div></div>
					</LiquidGlass>
					<div
						class="drawer-motion-surface content-corners pointer-events-none absolute inset-0 rounded-[inherit] bg-background"
						aria-hidden="true"
					></div>

					<!-- 实际内容覆盖且可滚动 -->
					<div class="relative z-10 flex h-full max-h-[80vh] flex-col">
						<div
							class="mb-4 flex touch-pan-x items-center justify-between p-4 pb-0"
							role="presentation"
							onpointerdown={startDrag}
							onpointermove={moveDrag}
							onpointerup={endDrag}
							onpointercancel={endDrag}
							onlostpointercapture={endDrag}
							transition:panelContents={{ duration: sidebarState.mobileDrawerDuration }}
						>
							<!-- 更新标题以使用翻译 -->
							<div class="flex items-center gap-3">
								<h2
									bind:this={heading}
									tabindex="-1"
									class="text-lg font-bold text-foreground outline-none"
								>
									<Crossfade
										key={(sidebarState.listTitle || 'nav.list') + $locale}
										inline
										class="inline-grid"
									>
										<span
											>{sidebarState.listTitle ? $t(sidebarState.listTitle) : $t('nav.list')}</span
										>
									</Crossfade>
								</h2>

								{#if sidebarState.availableModes.length > 1}
									<Crossfade key={sidebarState.listTitle} class="ml-1">
										<SegmentedControl
											items={sidebarState.availableModes.map((m) => ({
												id: m.id,
												label: $t(m.label),
												icon: m.icon
											}))}
											activeId={sidebarState.viewMode}
											onSelect={(id) => sidebarState.setViewMode(id)}
											size="sm"
											noShadow={true}
											class="!p-0"
										/>
									</Crossfade>
								{/if}
							</div>

							<button
								type="button"
								class="rounded-full p-2 text-muted-foreground transition-colors hover:bg-secondary/20 hover:text-foreground"
								aria-label={$t('common.close')}
								onclick={close}
							>
								<span class="block size-5">
									<X size={20} />
								</span>
							</button>
						</div>

						<div
							class="flex min-h-0 flex-1 flex-col"
							transition:panelContents={{
								duration: sidebarState.mobileDrawerDuration,
								delay: 25,
								staggerRows: true
							}}
						>
							<ScrollContainer bind:ref={listViewport} class="flex-1 overflow-y-auto px-4 pb-4">
								<div
									class="drawer-list-track relative isolate"
									role="presentation"
									onpointermove={highlightRow}
									onpointerdown={highlightRow}
									onpointerleave={clearHighlight}
									onpointercancel={clearHighlight}
									onpointerup={(event) => {
										if (event.pointerType === 'touch') clearHighlight();
									}}
								>
									<span
										aria-hidden="true"
										class="pointer-events-none absolute origin-top-left rounded-lg bg-accent/40"
										use:selectionIndicator={{
											target: highlightedRow,
											stretch: false,
											duration: 150,
											keyboardDuration: 120
										}}
										hidden
									></span>
									<sidebarState.listComponent {...sidebarState.listProps} />
								</div>
							</ScrollContainer>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.drawer-panel {
		transform-origin: 0 0;
	}
	.drawer-list-track:global([data-selection-ready]) :global(.sidebar-item-inactive) {
		position: relative;
	}
	.drawer-list-track:global([data-selection-ready]) :global(.sidebar-item-inactive:hover) {
		background-color: transparent;
	}
	.drawer-motion-surface {
		opacity: 0;
		transition: opacity 80ms ease-out;
	}
	.drawer-panel:is(.moving, .dragging) .drawer-motion-surface {
		opacity: 1;
		transition-duration: 0ms;
	}
</style>
