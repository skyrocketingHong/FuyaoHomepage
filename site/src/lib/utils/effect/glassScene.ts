import { createRimLens, supportsSvgBackdropFilter } from './liquidGlass.ts';
import { contrastFloor, glassMaterial, sampleGlass, useLightInk } from './glassMaterial.ts';

type Policy = 'lens' | 'live' | 'overlay' | 'off';
interface Surface {
	node: HTMLElement;
	policy: Policy;
	lens?: ReturnType<typeof createRimLens>;
	lightInk?: boolean;
	key?: string;
}

const surfaces = new Map<HTMLElement, Surface>();
let observer: ResizeObserver | undefined;
let schedule: (() => void) | undefined;
let invalidate: (() => void) | undefined;

export function requestGlassUpdate() {
	schedule?.();
}

export function refreshGlassBackground() {
	invalidate?.();
}

function reset(surface: Surface) {
	surface.lens?.clear();
	surface.lens = undefined;
	const { node } = surface;
	delete node.dataset.glass;
	for (const name of ['density', 'kept', 'floor']) node.style.removeProperty('--glass-' + name);
}

/** Register existing shells without wrapping or replacing their children. */
export function glassSurface(node: HTMLElement, policy: Policy = 'lens') {
	const surface: Surface = { node, policy };
	function destroy() {
		observer?.unobserve(node);
		surfaces.delete(node);
		reset(surface);
	}
	function update(value: Policy) {
		if (value === 'off' || node.closest('.lightbox-details')) return destroy();
		surface.policy = value;
		surfaces.set(node, surface);
		observer?.observe(node);
		schedule?.();
	}
	update(policy);
	return { update, destroy };
}

/** One readback per background frame. Match the wallpaper's centered object-fit
 * crop and its existing readability overlay. A tainted canvas is discarded. */
function snapshot(source: HTMLCanvasElement | HTMLImageElement, photo = false) {
	const bounds = source.getBoundingClientRect();
	if (!bounds.width || !bounds.height) return;
	const canvas = document.createElement('canvas');
	const scale = Math.min(1, 512 / Math.max(bounds.width, bounds.height));
	const w = (canvas.width = Math.max(1, Math.round(scale * bounds.width)));
	const h = (canvas.height = Math.max(1, Math.round(scale * bounds.height)));
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) return;
	try {
		if (source instanceof HTMLImageElement) {
			if (!source.complete || !source.naturalWidth) return;
			const ratio = (photo ? Math.min : Math.max)(
				w / source.naturalWidth,
				h / source.naturalHeight
			);
			const width = source.naturalWidth * ratio,
				height = source.naturalHeight * ratio;
			if (photo) context.fillRect(0, 0, w, h);
			context.drawImage(source, (w - width) / 2, (h - height) / 2, width, height);
			if (!photo) {
				context.fillStyle = getComputedStyle(source)
					.getPropertyValue('--wallpaper-readability-overlay')
					.trim();
				context.fillRect(0, 0, w, h);
			}
		} else context.drawImage(source, 0, 0, w, h);
		return { pixels: context.getImageData(0, 0, w, h), bounds };
	} catch {
		return;
	}
}

function storedInk(key: string) {
	try {
		const value = localStorage.getItem(key);
		if (value === '1' || value === '0') return value === '1';
	} catch {
		/* Storage can be disabled. */
	}
}

/** BackgroundLayer owns a single observer set, including internal scroll containers. */
export function watchGlassScene(mode: string, dark: boolean, route: string) {
	const plain = mode === 'solid' || mode === 'newsroom';
	const solid = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
	const contrast = matchMedia('(prefers-contrast: more)');
	const lensSupported = supportsSvgBackdropFilter();
	const styles = new Map<string, { saturation: number; brightness: number }>();
	let frame = 0;
	let dirty = true;
	let scene: ReturnType<typeof snapshot>;
	let photo: ReturnType<typeof snapshot>;
	let previousPhoto: HTMLImageElement | null = null;
	let backgroundTimer: ReturnType<typeof setTimeout> | undefined;
	let lastFrame = 0;

	function render() {
		frame = 0;
		const image = document.querySelector<HTMLImageElement>('[data-current-photo] picture img');
		if (image !== previousPhoto || dirty) {
			previousPhoto = image;
			photo = image && !solid.matches ? snapshot(image, true) : undefined;
		}
		if (dirty) {
			lastFrame = performance.now();
			const selector =
				mode === 'image'
					? '.z-background picture img'
					: mode === 'mosaic'
						? '.z-background canvas:first-child'
						: '';
			const source =
				selector && document.querySelectorAll<HTMLCanvasElement | HTMLImageElement>(selector);
			scene =
				source && source.length && !solid.matches ? snapshot(source[source.length - 1]) : undefined;
			dirty = false;
		}

		type Reading = { surface: Surface; sample?: ReturnType<typeof sampleGlass>; lens: boolean };
		const rows = new Map<string, Reading[]>();
		const indices = new Map<string, number>();
		const chrome = document.querySelector('.header-chrome.opacity-100');
		const photoBounds = image?.getBoundingClientRect();
		for (const surface of surfaces.values()) {
			const { node, policy } = surface;
			const stage = node.closest('.photo-lightbox-stage');
			if (plain && !stage && !node.hasAttribute('popover')) {
				if (node.dataset.glass) reset(surface);
				continue;
			}
			if (image && !stage) {
				surface.lens?.update(false);
				continue;
			}
			const rect = node.getBoundingClientRect();
			const header = node.closest('header');
			const group = stage
				? 'photo'
				: header
					? 'header'
					: node.closest('.main-content')
						? 'content'
						: 'panel';
			const index = indices.get(group) ?? 0;
			indices.set(group, index + 1);
			if (
				!rect.width ||
				!rect.height ||
				rect.bottom <= 0 ||
				rect.top >= innerHeight ||
				rect.right <= 0 ||
				rect.left >= innerWidth
			) {
				surface.lens?.update(false);
				continue;
			}
			const live =
				policy !== 'lens' ||
				Boolean(header && chrome) ||
				Boolean(node.parentElement?.closest('.liquid-glass-shell,.drawer-panel'));
			const source = stage ? photo : live ? undefined : scene;
			const sample =
				source &&
				sampleGlass(
					source.pixels,
					rect,
					stage && photoBounds ? photoBounds : source.bounds,
					Boolean(stage)
				);
			const key = `glass-ink:${mode}:${route}:${group}:${index}`;
			if (surface.key !== key) {
				surface.key = key;
				surface.lightInk = storedInk(key);
			}
			const row = `${group}:${Math.round((header ? rect.top + rect.height / 2 : rect.top) / 4)}:${live}`;
			const entries = rows.get(row) ?? [];
			entries.push({ surface, sample, lens: lensSupported && !live && !stage && !solid.matches });
			rows.set(row, entries);
		}
		// Read all lens geometry before writing tint properties to avoid layout
		// recalculation between cards during scrolling.
		for (const entries of rows.values()) {
			for (const { surface, lens } of entries) {
				if (lens) {
					surface.lens ??= createRimLens(surface.node);
					surface.lens.update(true);
				} else if (surface.lens) {
					surface.lens.clear();
					surface.lens = undefined;
				}
			}
		}
		for (const entries of rows.values()) {
			const luma =
				entries.reduce((sum, item) => sum + (item.sample?.luminance ?? 0.5), 0) / entries.length;
			const light = dark || (!!entries[0].sample && useLightInk(luma, entries[0].surface.lightInk));
			for (const { surface, sample } of entries) {
				const { node } = surface;
				if (!dark && sample && surface.lightInk !== light && !solid.matches) {
					surface.lightInk = light;
					try {
						localStorage.setItem(surface.key!, light ? '1' : '0');
					} catch {
						/* Session only. */
					}
				}
				const { density, saturation } = glassMaterial(sample, light);
				const state = dark ? 'dark' : light ? 'shade' : 'light';
				if (node.dataset.glass !== state) node.dataset.glass = state;
				let filter = styles.get(state);
				if (!filter) {
					const css = getComputedStyle(node);
					filter = {
						saturation: Number(css.getPropertyValue('--glass-vivid')),
						brightness: 1 + Number(css.getPropertyValue('--glass-lift'))
					};
					styles.set(state, filter);
				}
				// The theme decides unreadable backgrounds. Use the worst possible
				// pixel for live overlays, never sample DOM or request another image.
				const secondary = Boolean(
					node.querySelector(
						'[class*="text-muted-foreground"],.bottom-info-container,.sidebar-section-title,.text-zinc-500,.status-detail'
					)
				);
				const extreme = light ? 1 : 0;
				const floor =
					sample || surface.policy !== 'lens' || mode === 'none'
						? contrastFloor(
								sample?.colors ?? [[extreme, extreme, extreme]],
								light,
								filter.saturation * saturation,
								filter.brightness,
								secondary
							)
						: 0;
				node.style.setProperty('--glass-density', density.toFixed(4));
				node.style.setProperty('--glass-kept', saturation.toFixed(4));
				node.style.setProperty('--glass-floor', floor.toFixed(4));
			}
		}
	}

	function request() {
		if (!frame) frame = requestAnimationFrame(render);
	}
	function refresh() {
		dirty = true;
		request();
	}
	schedule = request;
	// Animated mosaics can produce 60 frames/s. Coalesce readbacks and keep
	// the trailing frame, while scroll continues to use the cached pixels.
	invalidate = () => {
		if (solid.matches || backgroundTimer) return;
		const delay = 100 - (performance.now() - lastFrame);
		if (delay <= 0) return refresh();
		backgroundTimer = setTimeout(() => {
			backgroundTimer = undefined;
			refresh();
		}, delay);
	};
	observer = new ResizeObserver(request);
	for (const { node } of surfaces.values()) observer.observe(node);
	const abort = new AbortController();
	const options = { signal: abort.signal, capture: true, passive: true };
	document.addEventListener('scroll', request, options);
	document.addEventListener(
		'load',
		(event) => {
			if (
				event.target instanceof HTMLImageElement &&
				event.target.closest('.z-background,.photo-lightbox-stage')
			)
				refresh();
		},
		options
	);
	for (const type of [
		'transitionrun',
		'transitionend',
		'transitioncancel',
		'animationend',
		'pointerdown',
		'pointerup',
		'toggle'
	]) {
		document.addEventListener(
			type,
			(event) => {
				if (
					event instanceof TransitionEvent &&
					!['transform', 'opacity', 'translate', 'scale'].includes(event.propertyName)
				)
					return;
				request();
			},
			options
		);
	}
	window.addEventListener('resize', refresh, options);
	solid.addEventListener('change', refresh, options);
	contrast.addEventListener('change', refresh, options);
	const shifts =
		typeof PerformanceObserver !== 'undefined' &&
		PerformanceObserver.supportedEntryTypes.includes('layout-shift')
			? new PerformanceObserver(request)
			: undefined;
	shifts?.observe({ type: 'layout-shift' });
	request();
	return () => {
		clearTimeout(backgroundTimer);
		cancelAnimationFrame(frame);
		observer?.disconnect();
		observer = undefined;
		shifts?.disconnect();
		abort.abort();
		schedule = invalidate = undefined;
	};
}
