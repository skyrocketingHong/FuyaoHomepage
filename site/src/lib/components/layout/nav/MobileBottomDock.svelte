<script lang="ts">
	/** One fixed dock. Only its owning document's scroll direction can fold it. */
	import MobileNav from '$lib/components/layout/nav/MobileNav.svelte';
	import BottomInfo from '$lib/components/layout/bottom-info/BottomInfo.svelte';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { page, navigating } from '$app/state';
	import { getContentScrollable, navItems } from '$lib/config/index';
	import { isActiveRoute } from '$lib/utils/domain/nav';
	import { prefersReducedMotion } from 'svelte/motion';

	let dock = $state<HTMLDivElement>();
	let folded = $state(false);
	let previousPath = '';
	let lockedUntil = 0;
	let pending: ReturnType<typeof setTimeout> | undefined;

	function setFold(next: boolean, immediate = false) {
		clearTimeout(pending);
		if (next === folded) return;
		if (next && dock?.querySelector(':focus-visible')) return;
		const delay = lockedUntil - performance.now();
		if (!immediate && delay > 0 && !prefersReducedMotion.current) {
			pending = setTimeout(() => setFold(next), delay);
			return;
		}
		folded = next;
		lockedUntil = performance.now() + (prefersReducedMotion.current ? 0 : 320);
	}
	function expand() {
		setFold(false, true);
	}
	$effect(() => {
		const node = dock;
		const path = page.url.pathname;
		const disabled =
			navigating.to ||
			!getContentScrollable(path) ||
			!navItems.some((item) => isActiveRoute(path, item.href));
		// Suspend the reader's dock without changing its fold state or scroll position.
		if (sidebarState.isMobileDrawerOpen) return;
		if (path !== previousPath || disabled) folded = false;
		previousPath = path;
		lockedUntil = 0;
		if (!node || disabled) return;
		const phone = matchMedia('(width < 768px)');
		const key = node.querySelector<HTMLElement>('.dock-expand')!;
		const size = new ResizeObserver(() =>
			node.style.setProperty('--fold-width', key.offsetWidth + 'px')
		);
		size.observe(key);
		let last = window.scrollY;
		let travel = 0;
		let jumping = false;
		let end: ReturnType<typeof setTimeout>;
		function reset() {
			last = window.scrollY;
			travel = 0;
			jumping = false;
			clearTimeout(end);
		}
		function jump() {
			jumping = true;
			clearTimeout(pending);
			clearTimeout(end);
			end = setTimeout(reset, 160);
		}
		function scroll() {
			const y = window.scrollY;
			const max = document.documentElement.scrollHeight - window.innerHeight;
			const delta = y - last;
			const bounced = last < 0 || last > max || y < 0 || y > max;
			last = y;
			if (jumping) {
				jump();
				return;
			}
			if (phone.matches && y <= 48) {
				travel = 0;
				setFold(false);
				return;
			}
			if (!phone.matches || bounced || Math.abs(delta) > innerHeight) {
				travel = 0;
				clearTimeout(pending);
				return;
			}
			if (travel * delta < 0) travel = 0;
			travel += delta;
			if (Math.abs(travel) >= 8) {
				setFold(travel > 0);
				travel = 0;
			}
		}
		function resize() {
			reset();
			expand();
		}
		function focus(event: FocusEvent) {
			if (
				event.target instanceof Element &&
				event.target !== key &&
				event.target.matches(':focus-visible')
			)
				expand();
		}
		node.addEventListener('focusin', focus);
		phone.addEventListener('change', resize);
		window.addEventListener('scroll', scroll, { passive: true });
		window.addEventListener('fuyao-section-jump', jump);
		return () => {
			size.disconnect();
			clearTimeout(end);
			clearTimeout(pending);
			node.removeEventListener('focusin', focus);
			phone.removeEventListener('change', resize);
			window.removeEventListener('scroll', scroll);
			window.removeEventListener('fuyao-section-jump', jump);
		};
	});
</script>

<div
	bind:this={dock}
	class="mobile-dock z-controls pointer-events-none fixed md:hidden"
	inert={sidebarState.isMobileDrawerOpen}
	class:folded
>
	<LiquidGlass
		variant="chrome"
		chromeEdge="bottom"
		liveBackdrop
		showGloss={false}
		contentLayout="fill"
		contentClass="h-full w-full !p-0"
		class="mobile-dock-capsule dock-nav h-[var(--mobile-nav-height)] w-full rounded-[var(--mobile-dock-capsule-radius)] !p-0 shadow-none"
	>
		<MobileNav {folded} {expand} />
	</LiquidGlass>
	<LiquidGlass
		variant="chrome"
		chromeEdge="bottom"
		liveBackdrop
		showGloss={false}
		contentLayout="fill"
		contentClass="h-full w-full !p-0"
		class="mobile-dock-capsule dock-info h-[var(--mobile-bottom-info-height)] w-full rounded-[var(--mobile-dock-capsule-radius)] !p-0 shadow-none"
	>
		<BottomInfo
			direction="horizontal"
			infoComponent={sidebarState.extraInfoComponent}
			infoComponentProps={{ ...sidebarState.extraInfoProps }}
			infoKey={sidebarState.extraInfoKey || 'default'}
		/>
	</LiquidGlass>
</div>
