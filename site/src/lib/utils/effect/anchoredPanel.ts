import { fade, type TransitionConfig } from 'svelte/transition';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const REDUCED_DURATION = 150;

export function prefersReducedPanelMotion(): boolean {
	return matchMedia(REDUCED_MOTION).matches;
}

export function panelEase(time: number): number {
	if (time <= 0 || time >= 1) return time;
	// Invert the x component of cubic-bezier(.32, .72, 0, 1) to get its y component.
	let low = 0;
	let high = 1;
	for (let i = 0; i < 12; i += 1) {
		const t = (low + high) / 2;
		const x = 0.96 * (1 - t) ** 2 * t + t ** 3;
		if (x < time) low = t;
		else high = t;
	}
	const t = (low + high) / 2;
	return 2.16 * (1 - t) ** 2 * t + 3 * (1 - t) * t ** 2 + t ** 3;
}

interface PanelTransition {
	anchor: DOMRect | null;
	duration: number;
	fromRadius?: number;
	layout?: HTMLElement;
}

/** Measures the two endpoints once so Svelte transitions and pointer-driven panels share geometry. */
export function measurePanelFrames(
	node: HTMLElement,
	{ anchor, fromRadius = 0, layout = node }: Omit<PanelTransition, 'duration'>
) {
	if (!anchor?.width || !anchor.height) return;
	const target = layout.getBoundingClientRect();
	if (!target.width || !target.height) return;
	const x = anchor.left - target.left;
	const y = anchor.top - target.top;
	const scaleX = anchor.width / target.width;
	const scaleY = anchor.height / target.height;
	const style = getComputedStyle(node);
	const cornerRadii = [
		style.borderTopLeftRadius,
		style.borderTopRightRadius,
		style.borderBottomRightRadius,
		style.borderBottomLeftRadius
	].map((radius) => parseFloat(radius) || 0);
	return (t: number, u = 1 - t) => {
		const horizontal = cornerRadii.map((r) => `${r * t + (fromRadius * u) / scaleX}px`);
		const vertical = cornerRadii.map((r) => `${r * t + (fromRadius * u) / scaleY}px`);
		return {
			transform: `translate(${x * u}px,${y * u}px) scale(${t + scaleX * u},${t + scaleY * u})`,
			borderRadius: `${horizontal.join(' ')} / ${vertical.join(' ')}`
		};
	};
}

/** Projects the same panel between its trigger and its layout frame. */
export function anchoredPanel(
	node: HTMLElement,
	{ duration, ...geometry }: PanelTransition
): TransitionConfig {
	if (prefersReducedPanelMotion() || !geometry.anchor?.width || !geometry.anchor.height) {
		return fade(node, { duration: REDUCED_DURATION });
	}
	const frame = measurePanelFrames(node, geometry);
	if (!frame) return { duration: 0 };
	return {
		duration,
		easing: panelEase,
		css: (t, u) => {
			const { transform, borderRadius } = frame(t, u);
			return `transform-origin:0 0;transform:${transform};border-radius:${borderRadius};`;
		}
	};
}

export function panelBackdrop(node: HTMLElement, { duration }: { duration: number }) {
	return fade(node, { duration: prefersReducedPanelMotion() ? REDUCED_DURATION : duration });
}

export function panelContents(
	node: HTMLElement,
	{
		duration,
		delay = 0,
		staggerRows = false
	}: { duration: number; delay?: number; staggerRows?: boolean }
): TransitionConfig {
	if (prefersReducedPanelMotion()) return { duration: 0 };
	// With this curve, the geometry is halfway through at about 16% of elapsed time.
	const start = panelEase(0.16 + delay / duration);
	const opacityAt = (t: number, from: number) => Math.max(0, (t - from) / (1 - from));
	const transition: TransitionConfig = {
		duration,
		easing: panelEase,
		css: (t) => `opacity:${opacityAt(t, start)}`
	};
	if (!staggerRows) return transition;

	const viewport = node.getBoundingClientRect();
	const rows = Array.from(node.querySelectorAll<HTMLElement>('a[href], button')).filter((row) => {
		const box = row.getBoundingClientRect();
		return box.height > 0 && box.bottom > viewport.top && box.top < viewport.bottom;
	});
	const entries = rows.map((row, index) => ({
		row,
		inlineOpacity: row.style.opacity,
		opacity: Number(getComputedStyle(row).opacity),
		start: panelEase(Math.min(0.8, 0.16 + (delay + index * 25) / duration))
	}));
	return {
		...transition,
		tick(t) {
			for (const entry of entries) {
				entry.row.style.opacity =
					t === 1 ? entry.inlineOpacity : String(entry.opacity * opacityAt(t, entry.start));
			}
		}
	};
}

/** Keeps tab navigation inside a custom modal while preserving the existing layout layer. */
export function handlePanelKeys(event: KeyboardEvent, close: () => void) {
	if (event.key === 'Escape') {
		event.preventDefault();
		event.stopPropagation();
		close();
		return;
	}
	if (event.key !== 'Tab' || !(event.currentTarget instanceof HTMLElement)) return;
	const dialog = event.currentTarget;
	const focusable = Array.from(
		dialog.querySelectorAll<HTMLElement>(
			'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]'
		)
	).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
	const first = focusable[0];
	const last = focusable.at(-1);
	const active = document.activeElement;
	if (
		event.shiftKey ? active === first || active?.getAttribute('tabindex') === '-1' : active === last
	) {
		event.preventDefault();
		(event.shiftKey ? last : first)?.focus({ preventScroll: true });
	}
}
