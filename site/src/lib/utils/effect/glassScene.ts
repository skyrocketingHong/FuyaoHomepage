import {
	chooseInk,
	createRenderer,
	resetGlass,
	snapshot,
	type GlassSurface
} from './glassRenderer';
import { sampleGlass } from './glassMaterial';
import type { GlassConfig } from './glassConfig';
type Policy = 'lens' | 'live' | 'overlay' | 'off';
interface Surface extends GlassSurface {
	policy: Policy;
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

/** Register existing shells without wrapping or replacing their children. */
export function glassSurface(node: HTMLElement, policy: Policy = 'lens') {
	const surface: Surface = { node, policy };
	function destroy() {
		observer?.unobserve(node);
		surfaces.delete(node);
		schedule?.();
		resetGlass(surface);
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

function storedInk(key: string) {
	try {
		const value = localStorage.getItem(key);
		if (value === '1' || value === '0') return value === '1';
	} catch {
		/* Storage can be disabled. */
	}
}

/** BackgroundLayer owns a single observer set, including internal scroll containers. */
export function watchGlassScene(
	mode: string,
	dark: boolean,
	route: string,
	config: GlassConfig,
	tints: { light: number; dark: number }
) {
	const plain = mode === 'solid' || mode === 'newsroom';
	const solid = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
	const contrast = matchMedia('(prefers-contrast: more)');
	const canvas = document.querySelector<HTMLCanvasElement>('[data-glass-compositor]') ?? undefined;
	const renderer = createRenderer(canvas, request);
	let frame = 0;
	let dirty = true;
	let scene: ReturnType<typeof snapshot>;
	let photo: ReturnType<typeof snapshot>;
	let previousPhoto: HTMLImageElement | null = null;
	let backgroundTimer: ReturnType<typeof setTimeout> | undefined;
	let lastFrame = 0;

	function render() {
		frame = 0;
		if (document.hidden) return;
		const fresh = dirty;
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
						? '.z-background canvas:not([data-glass-compositor])'
						: '';
			const source =
				selector && document.querySelectorAll<HTMLCanvasElement | HTMLImageElement>(selector);
			scene =
				source && source.length && !solid.matches ? snapshot(source[source.length - 1]) : undefined;
			dirty = false;
		}

		type Reading = {
			surface: Surface;
			sample?: ReturnType<typeof sampleGlass>;
			lens: boolean;
			rect: DOMRect;
		};
		const rows = new Map<string, Reading[]>();
		const indices = new Map<string, number>();
		const chrome = document.querySelector('.header-chrome.opacity-100');
		const photoBounds = image?.getBoundingClientRect();
		for (const surface of surfaces.values()) {
			const { node, policy } = surface;
			const stage = node.closest('.photo-lightbox-stage');
			if (plain && !stage && !node.hasAttribute('popover')) {
				if (node.dataset.glass) resetGlass(surface);
				continue;
			}
			if (image && !stage) {
				surface.lens?.clear();
				surface.lens = undefined;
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
				surface.lens?.clear();
				surface.lens = undefined;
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
			entries.push({ surface, sample, rect, lens: !live && !stage });
			rows.set(row, entries);
		}
		for (const entries of rows.values()) {
			const sampled = entries.filter((item) => item.sample);
			const luma = sampled.length
				? sampled.reduce((sum, item) => sum + item.sample!.luminance, 0) / sampled.length
				: undefined;
			const light = chooseInk(config, dark, luma, entries[0].surface.lightInk);
			for (const { surface, sample, lens, rect } of entries) {
				if (
					sample &&
					config.adaptation.ink === 'auto' &&
					surface.lightInk !== light &&
					!solid.matches
				) {
					surface.lightInk = light;
					try {
						localStorage.setItem(surface.key!, light ? '1' : '0');
					} catch {
						/* Session only. */
					}
				}
				renderer.paint(
					surface,
					rect,
					config,
					light,
					sample,
					lens,
					solid.matches || contrast.matches,
					tints[light ? 'dark' : 'light']
				);
			}
		}
		renderer.finish(scene, config, fresh);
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
	document.addEventListener('visibilitychange', refresh, options);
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
		renderer.destroy();
		clearTimeout(backgroundTimer);
		cancelAnimationFrame(frame);
		observer?.disconnect();
		observer = undefined;
		shifts?.disconnect();
		abort.abort();
		schedule = invalidate = undefined;
	};
}
