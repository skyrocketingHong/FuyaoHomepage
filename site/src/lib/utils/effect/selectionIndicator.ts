type SelectionOptions = {
	key?: string;
	easing?: string;
	target?: HTMLElement | null;
	stretch?: boolean;
	axis?: 'x' | 'y';
	insetProperty?: string;
	duration: number;
	mobileDuration?: number;
	keyboardDuration: number;
};

type Rect = { left: number; top: number; width: number; height: number };

const optionSelector = '[data-selection-option]';
const activeSelector = '[data-selection-active]';
const easing = 'ease-in-out';

function transform(from: Rect, to: Rect): string {
	return `translate3d(${from.left - to.left}px, ${from.top - to.top}px, 0) scale(${from.width / to.width}, ${from.height / to.height})`;
}

function motionFrames(from: Rect, to: Rect, axis: 'x' | 'y'): Keyframe[] {
	const horizontal = axis === 'x';
	const travel = horizontal ? to.left - from.left : to.top - from.top;
	const stretch =
		Math.sign(travel) * Math.min(Math.abs(travel) * 0.24, horizontal ? to.width : to.height);
	const width = horizontal ? to.width + Math.abs(stretch) : to.width * 0.85;
	const height = horizontal ? to.height * 0.85 : to.height + Math.abs(stretch);
	const midpoint = {
		left: (from.left + to.left + from.width - width) / 2 + (horizontal ? stretch * 0.2 : 0),
		top: (from.top + to.top + from.height - height) / 2 + (horizontal ? 0 : stretch * 0.2),
		width,
		height
	};
	return [
		{ transform: transform(from, to) },
		{ transform: transform(midpoint, to), offset: 0.48 },
		{ transform: 'none' }
	];
}

/** 在固定热区下移动一个选中底板。JS 不可用时由当前选项的静态底板回退。 */
export function selectionIndicator(indicator: HTMLElement, options: SelectionOptions) {
	const parent = indicator.parentElement;
	if (!parent || typeof indicator.animate !== 'function' || typeof ResizeObserver !== 'function')
		return;
	const track = parent;

	const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
	let targetRect: Rect | undefined;
	let animation: Animation | undefined;
	let keyboardTarget: HTMLElement | null = null;

	function readRect(element: HTMLElement): Rect {
		const origin = track.getBoundingClientRect();
		const bounds = element.getBoundingClientRect();
		return {
			left: bounds.left - origin.left + track.scrollLeft - track.clientLeft,
			top: bounds.top - origin.top + track.scrollTop - track.clientTop,
			width: bounds.width,
			height: bounds.height
		};
	}

	function updatePosition(animate: boolean) {
		const target =
			'target' in options ? options.target : track.querySelector<HTMLElement>(activeSelector);
		const bounds = target ? readRect(target) : null;
		const inset = options.insetProperty
			? Number.parseFloat(getComputedStyle(track).getPropertyValue(options.insetProperty)) || 0
			: 0;
		if (!bounds || bounds.width <= 2 * inset || bounds.height <= 2 * inset) {
			animation?.cancel();
			indicator.hidden = true;
			targetRect = undefined;
			return;
		}

		const next = {
			left: bounds.left + inset,
			top: bounds.top + inset,
			width: bounds.width - 2 * inset,
			height: bounds.height - 2 * inset
		};
		if (
			targetRect?.left === next.left &&
			targetRect.top === next.top &&
			targetRect.width === next.width &&
			targetRect.height === next.height
		) {
			return;
		}

		const from = targetRect ? readRect(indicator) : undefined;
		animation?.cancel();
		targetRect = next;
		indicator.hidden = false;
		indicator.style.left = `${next.left}px`;
		indicator.style.top = `${next.top}px`;
		indicator.style.width = `${next.width}px`;
		indicator.style.height = `${next.height}px`;
		if (!animate || !from) return;

		const keyboard = keyboardTarget === target;
		keyboardTarget = null;
		const reduced = reducedMotion.matches;
		const duration =
			options.mobileDuration && matchMedia('(width < 768px)').matches
				? options.mobileDuration
				: options.duration;
		const frames = reduced
			? [{ opacity: 0 }, { opacity: 1 }]
			: options.stretch === false
				? [{ transform: transform(from, next) }, { transform: 'none' }]
				: motionFrames(from, next, options.axis ?? 'x');
		animation = indicator.animate(frames, {
			duration: reduced ? 150 : keyboard ? options.keyboardDuration : duration,
			easing: options.easing ?? easing
		});
	}

	function rememberInput(event: MouseEvent) {
		keyboardTarget =
			event.detail === 0 && event.target instanceof Element
				? event.target.closest<HTMLElement>(optionSelector)
				: null;
	}

	const observer = new ResizeObserver(() => updatePosition(false));
	function observeOptions() {
		observer.disconnect();
		observer.observe(track);
		track.querySelectorAll(optionSelector).forEach((element) => observer.observe(element));
	}

	function stopMotion() {
		animation?.cancel();
		updatePosition(false);
	}

	updatePosition(false);
	observeOptions();
	track.dataset.selectionReady = '';
	track.addEventListener('click', rememberInput, true);
	reducedMotion.addEventListener('change', stopMotion);

	return {
		update(next: SelectionOptions) {
			const selectionChanged = options.key !== next.key || options.target !== next.target;
			options = next;
			updatePosition(selectionChanged);
			observeOptions();
		},
		destroy() {
			animation?.cancel();
			observer.disconnect();
			track.removeEventListener('click', rememberInput, true);
			reducedMotion.removeEventListener('change', stopMotion);
			delete track.dataset.selectionReady;
		}
	};
}
