<script lang="ts">
	/**
	 * 移动端列表抽屉组件
	 *
	 * 在移动端点击列表按钮时从顶部弹出的抽屉，用于显示侧边栏列表内容。
	 */
	import { placeScrim } from '$lib/utils/effect/pageScroll';
	import { onMount, untrack } from 'svelte';
	import { glassSurface } from '$lib/utils/effect/glassScene';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import { sidebarState } from '$lib/stores/app.svelte';
	import X from 'lucide-svelte/icons/x';
	import { t, locale } from '$lib/i18n/store'; // 添加翻译导入
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import SegmentedControl from '$lib/components/ui/display/SegmentedControl.svelte';
	import { selectionIndicator } from '$lib/utils/effect/selectionIndicator';
	import {
		handlePanelKeys,
		measurePanelFrames,
		panelBackdrop,
		prefersReducedPanelMotion
	} from '$lib/utils/effect/anchoredPanel';

	let panel = $state<HTMLDivElement>();
	let panelLayout = $state<HTMLDivElement>();
	let heading = $state<HTMLHeadingElement>();
	let dragHandle = $state<HTMLDivElement>();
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

	const drawerOpen = $derived(
		sidebarState.isMobileDrawerOpen && Boolean(sidebarState.listComponent)
	);
	type DrawerList = {
		component: NonNullable<typeof sidebarState.listComponent>;
		props: typeof sidebarState.listProps;
		title: typeof sidebarState.listTitle;
		modes: typeof sidebarState.availableModes;
		viewMode: typeof sidebarState.viewMode;
	};
	let renderedList = $state.raw<DrawerList | null>(null);
	let presentedOpen = false;
	let panelMotion: Animation | undefined;
	let contentFades: Animation[] = [];
	const panelEasing = 'cubic-bezier(.32,.72,0,1)';
	let releaseSpeed: number | undefined;
	let drag: {
		id: number;
		handle: HTMLElement;
		startY: number;
		matrix: DOMMatrixReadOnly;
		height: number;
		top: number;
		bottomInset: number;
		distance: number;
		lastTime: number;
		velocity: number;
	} | null = null;

	// A route can clear the sidebar list while the drawer is still on screen.
	$effect.pre(() => {
		const component = sidebarState.listComponent;
		if (!drawerOpen || !component) return;
		renderedList = {
			component,
			props: sidebarState.listProps,
			title: sidebarState.listTitle,
			modes: sidebarState.availableModes,
			viewMode: sidebarState.viewMode
		};
	});

	$effect(() => {
		const open = drawerOpen;
		const node = panel;
		if (!node || presentedOpen === open) return;
		untrack(() => {
			const fresh = open && !panelMotion;
			presentedOpen = open;
			const velocity = releaseSpeed;
			releaseSpeed = undefined;
			clearDrag();
			clearHighlight();
			if (open) heading?.focus({ preventScroll: true });
			else getVisibleTrigger()?.focus({ preventScroll: true });
			animatePanel(node, open, sidebarState.mobileDrawerDuration, {
				fresh,
				velocity,
				contents: true
			});
		});
	});

	onMount(() => {
		const tablet = matchMedia('(min-width:768px)');
		const closeOnTablet = () => {
			if (tablet.matches) close();
		};
		tablet.addEventListener('change', closeOnTablet);
		const preference = matchMedia('(prefers-reduced-motion: reduce)');
		const stop = () => {
			if (
				!panel ||
				(!panelMotion && !drag && !contentFades.some((fade) => fade.playState === 'running'))
			)
				return;
			clearDrag();
			cancelContentFades();
			finishMotion(panel, drawerOpen);
			presentedOpen = drawerOpen;
		};
		window.addEventListener('resize', stop);
		preference.addEventListener('change', stop);
		return () => {
			tablet.removeEventListener('change', closeOnTablet);
			window.removeEventListener('resize', stop);
			preference.removeEventListener('change', stop);
			clearDrag();
			panelMotion?.cancel();
			cancelContentFades();
		};
	});

	function close() {
		sidebarState.closeMobileDrawer();
	}

	function getVisibleTrigger() {
		const trigger = sidebarState.mobileDrawerTrigger;
		return trigger?.isConnected && !trigger.closest('[inert]') && trigger.getClientRects().length
			? trigger
			: null;
	}

	function readFrame(node: HTMLElement) {
		const style = getComputedStyle(node);
		return { transform: style.transform, borderRadius: style.borderRadius, opacity: style.opacity };
	}

	function readMatrix(transform: string) {
		return new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
	}

	function getViewportBounds(node: HTMLElement) {
		const viewport = window.visualViewport;
		const {
			offsetLeft = 0,
			offsetTop = 0,
			width = window.innerWidth,
			height = window.innerHeight
		} = viewport ?? {};
		const bottomInset =
			parseFloat(getComputedStyle(node).getPropertyValue('--drawer-safe-bottom')) || 0;
		return {
			left: offsetLeft,
			top: offsetTop,
			right: offsetLeft + width,
			bottom: offsetTop + height - bottomInset
		};
	}

	function releaseEasing(
		node: HTMLElement,
		from: DOMRect,
		to: DOMRect,
		velocity: number,
		duration: number
	) {
		const distance = to.top - from.top;
		if (Math.abs(distance) <= 1) return panelEasing;
		const viewport = getViewportBounds(node);
		// A negative first control point allows the panel to follow the release before turning.
		// Its Bézier weight is at most 4/9, so reserve room at every affected edge.
		const edges = [
			[from.left - viewport.left, to.left - from.left],
			[from.top - viewport.top, to.top - from.top],
			[viewport.right - from.right, from.right - to.right],
			[viewport.bottom - from.bottom, from.bottom - to.bottom]
		];
		const overshoot = edges.reduce(
			(limit, [room, travel]) =>
				travel > 0 ? Math.min(limit, (2.25 * Math.max(0, room)) / travel) : limit,
			0.15
		);
		const initial = Math.max(-overshoot, Math.min(0.95, (velocity * duration * 0.32) / distance));
		return `cubic-bezier(.32,${initial},.25,1)`;
	}

	function clearDrag() {
		const activeDrag = drag;
		drag = null;
		dragging = false;
		if (activeDrag?.handle.hasPointerCapture(activeDrag.id)) {
			activeDrag.handle.releasePointerCapture(activeDrag.id);
		}
	}

	function cancelContentFades() {
		for (const animation of contentFades) animation.cancel();
		contentFades = [];
	}

	function finishMotion(node: HTMLElement, open: boolean) {
		panelMotion?.cancel();
		panelMotion = undefined;
		node.style.removeProperty('transform');
		node.style.removeProperty('border-radius');
		moving = false;
		if (!open && !drawerOpen) {
			cancelContentFades();
			renderedList = null;
			sidebarState.mobileDrawerTrigger = null;
			sidebarState.mobileDrawerAnchor = null;
		}
	}

	function animateContent(open: boolean, duration: number, fresh: boolean) {
		const viewport = listViewport?.getBoundingClientRect();
		const rows = Array.from(
			listViewport?.querySelectorAll<HTMLElement>('a[href], button') ?? []
		).filter((row) => {
			const box = row.getBoundingClientRect();
			return viewport && box.height > 0 && box.bottom > viewport.top && box.top < viewport.bottom;
		});
		const nodes = dragHandle ? [dragHandle, ...rows] : rows;
		const opacity = nodes.map((node) => (fresh ? '0' : getComputedStyle(node).opacity));
		cancelContentFades();
		nodes.forEach((node, index) => {
			const first = opacity[index];
			const last = open ? getComputedStyle(node).opacity : '0';
			const offset = open ? Math.min(0.8, 0.16 + (index * 25) / duration) : 0.3;
			const frames = open
				? [{ opacity: first }, { opacity: first, offset }, { opacity: last }]
				: [{ opacity: first }, { opacity: last, offset }, { opacity: last }];
			const animation = node.animate(frames, { duration, fill: 'both' });
			contentFades.push(animation);
			if (open) {
				void animation.finished.then(
					() => animation.cancel(),
					() => {}
				);
			}
		});
	}

	function animatePanel(
		node: HTMLElement,
		open: boolean,
		duration: number,
		{
			fresh = false,
			velocity,
			contents = false
		}: {
			fresh?: boolean;
			velocity?: number;
			contents?: boolean;
		} = {}
	) {
		const current = readFrame(node);
		const visualBounds = velocity ? node.getBoundingClientRect() : undefined;
		panelMotion?.cancel();
		node.style.removeProperty('transform');
		node.style.removeProperty('border-radius');
		const reduced = prefersReducedPanelMotion();
		const anchor = fresh
			? sidebarState.mobileDrawerAnchor
			: (getVisibleTrigger()?.getBoundingClientRect() ?? null);
		const frame =
			!reduced && panelLayout
				? measurePanelFrames(node, {
						anchor,
						layout: panelLayout,
						fromRadius: (anchor?.height ?? 0) / 2
					})
				: undefined;

		if (typeof node.animate !== 'function') {
			finishMotion(node, open);
			return;
		}

		let frames: Keyframe[];
		let easing = panelEasing;
		if (frame) {
			const target = frame(open ? 1 : 0);
			frames = [fresh ? frame(0) : current, target];
			if (velocity && visualBounds) {
				const destination = open ? panelLayout?.getBoundingClientRect() : anchor;
				if (destination)
					easing = releaseEasing(node, visualBounds, destination, velocity, duration);
			}
			if (contents) animateContent(open, duration, fresh);
		} else {
			cancelContentFades();
			duration = 150;
			easing = 'ease-out';
			frames = [
				{ opacity: fresh ? 0 : current.opacity, transform: reduced ? 'none' : current.transform },
				{ opacity: open ? 1 : 0, transform: reduced ? 'none' : open ? 'none' : current.transform }
			];
		}

		moving = Boolean(frame);
		const animation = node.animate(frames, { duration, easing, fill: 'both' });
		panelMotion = animation;
		void animation.finished.then(
			() => {
				if (panelMotion === animation) finishMotion(node, open);
			},
			() => {}
		);
	}

	function startDrag(event: PointerEvent) {
		if (
			event.pointerType !== 'touch' ||
			!event.isPrimary ||
			event.button !== 0 ||
			drag ||
			!drawerOpen ||
			!panel ||
			!panelLayout ||
			typeof panel.animate !== 'function' ||
			prefersReducedPanelMotion() ||
			(event.target instanceof Element && event.target.closest('button, a, input'))
		)
			return;

		const handle = event.currentTarget as HTMLElement;
		handle.setPointerCapture(event.pointerId);
		const current = readFrame(panel);
		const bounds = panelLayout.getBoundingClientRect();
		const bottomInset = parseFloat(
			getComputedStyle(panel).getPropertyValue('--drawer-safe-bottom')
		);
		drag = {
			id: event.pointerId,
			handle,
			startY: event.clientY,
			matrix: readMatrix(current.transform),
			height: bounds.height,
			top: bounds.top,
			bottomInset: Number.isFinite(bottomInset) ? bottomInset : 0,
			distance: 0,
			lastTime: event.timeStamp,
			velocity: 0
		};
		panel.style.transform = current.transform;
		panel.style.borderRadius = current.borderRadius;
		panelMotion?.cancel();
		panelMotion = undefined;
		dragging = true;
	}

	function moveDrag(event: PointerEvent) {
		if (!panel || !drag || drag.id !== event.pointerId) return;
		const { matrix, height, top, bottomInset, startY } = drag;
		const raw = Math.max(0, event.clientY - startY);
		const viewport = window.visualViewport;
		const viewportBottom = viewport ? viewport.height + viewport.offsetTop : window.innerHeight;
		const progress = Math.min(1, raw / 96);
		const scaleX = matrix.a - Math.max(0, matrix.a - 0.82) * progress;
		const scaleY = matrix.d - Math.max(0, matrix.d - 0.82) * progress;
		const maxDistance = Math.max(
			0,
			viewportBottom - bottomInset - top - matrix.f - scaleY * height
		);
		const edge = Math.min(32, maxDistance);
		const limit = maxDistance - edge;
		const dy =
			edge && raw > limit
				? limit + edge * (1 - Math.exp(-(raw - limit) / edge))
				: Math.min(raw, limit);
		panel.style.transform = `translate(${matrix.e}px,${matrix.f + dy}px) scale(${scaleX},${scaleY})`;
		drag.velocity = (dy - drag.distance) / Math.max(1, event.timeStamp - drag.lastTime);
		drag.distance = dy;
		drag.lastTime = event.timeStamp;
	}

	function endDrag(event: PointerEvent) {
		if (!panel || !drag || drag.id !== event.pointerId) return;
		const { distance, lastTime, velocity } = drag;
		const released = event.type === 'pointerup';
		const speed = released && event.timeStamp - lastTime <= 70 ? velocity : 0;
		clearDrag();
		if (!drawerOpen) return;
		if (released && distance + speed * 90 > 64) {
			releaseSpeed = speed;
			close();
		} else {
			animatePanel(panel, true, 200, { velocity: speed });
		}
	}
</script>

<div class="mobile-drawer z-modal pointer-events-none absolute inset-x-0 top-0 md:hidden">
	{#if drawerOpen}
		<!-- 背景遮罩 -->
		<button
			type="button"
			use:placeScrim
			class="page-scrim pointer-events-auto absolute inset-0 cursor-pointer bg-background/60 backdrop-blur-sm inert:pointer-events-none"
			onclick={close}
			aria-label={$t('common.close')}
			tabindex="-1"
			transition:panelBackdrop={{ duration: sidebarState.mobileDrawerDuration }}
		></button>
	{/if}

	{#if renderedList}
		<!-- 抽屉内容 -->
		<div bind:this={panelLayout} class="fixed inset-x-0 top-0 max-h-[80vh] w-full">
			<div
				bind:this={panel}
				use:glassSurface={'overlay'}
				class="drawer-panel content-corners pointer-events-auto relative max-h-[80vh] w-full overflow-hidden rounded-b-2xl inert:pointer-events-none"
				class:moving
				class:dragging
				role="dialog"
				tabindex="-1"
				aria-modal={drawerOpen ? true : undefined}
				aria-label={$t(renderedList.title || 'nav.list')}
				inert={!drawerOpen}
				onkeydown={(event) => handlePanelKeys(event, close)}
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
							bind:this={dragHandle}
							class="mb-4 flex touch-pan-x items-center justify-between p-4 pb-0"
							role="presentation"
							onpointerdown={startDrag}
							onpointermove={moveDrag}
							onpointerup={endDrag}
							onpointercancel={endDrag}
							onlostpointercapture={endDrag}
						>
							<!-- 更新标题以使用翻译 -->
							<div class="flex items-center gap-3">
								<h2
									bind:this={heading}
									tabindex="-1"
									class="text-lg font-bold text-foreground outline-none"
								>
									<Crossfade
										key={(renderedList.title || 'nav.list') + $locale}
										inline
										class="inline-grid"
									>
										<span>{renderedList.title ? $t(renderedList.title) : $t('nav.list')}</span>
									</Crossfade>
								</h2>

								{#if renderedList.modes.length > 1}
									<Crossfade key={renderedList.title} class="ml-1">
										<SegmentedControl
											items={renderedList.modes.map((m) => ({
												id: m.id,
												label: $t(m.label),
												icon: m.icon
											}))}
											activeId={renderedList.viewMode}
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

						<div class="flex min-h-0 flex-1 flex-col">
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
									<renderedList.component {...renderedList.props} />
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
		--drawer-safe-bottom: env(safe-area-inset-bottom, 0px);
		transform-origin: 0 0;
	}
	.drawer-list-track:global([data-selection-ready]) :global(.sidebar-item-inactive) {
		position: relative;
	}
	@media (hover: hover) {
		.drawer-list-track:global([data-selection-ready]) :global(.sidebar-item-inactive:hover) {
			background-color: transparent;
		}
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
