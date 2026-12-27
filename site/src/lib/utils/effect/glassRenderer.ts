/** The same material, sampling and refraction code runs in the public site and the private editor. */
import type { GlassConfig } from './glassConfig';
import { createCompositor, type Region } from './glassCompositor';
import { glassMaterial, contrastFloor, useLightInk, sampleGlass } from './glassMaterial';
import { createRimLens, supportsSvgBackdropFilter } from './liquidGlass';

export interface GlassSurface {
	node: HTMLElement;
	lens?: ReturnType<typeof createRimLens>;
	lightInk?: boolean;
}

export function snapshot(source: HTMLImageElement | HTMLCanvasElement, photo = false) {
	const bounds = source.getBoundingClientRect();
	if (!bounds.width || !bounds.height) return;
	const { width, height } = bounds;
	let texture: HTMLCanvasElement;
	if (source instanceof HTMLImageElement) {
		if (!source.complete || !source.naturalWidth) return;
		texture = document.createElement('canvas');
		const scale = Math.min(1, 2560 / Math.max(width, height));
		texture.width = Math.max(1, Math.round(width * scale));
		texture.height = Math.max(1, Math.round(height * scale));
		const ctx = texture.getContext('2d');
		if (!ctx) return;
		const ratio = (photo ? Math.min : Math.max)(
			texture.width / source.naturalWidth,
			texture.height / source.naturalHeight
		);
		const w = source.naturalWidth * ratio,
			h = source.naturalHeight * ratio;
		if (photo) ctx.fillRect(0, 0, texture.width, texture.height);
		ctx.drawImage(source, (texture.width - w) / 2, (texture.height - h) / 2, w, h);
		const overlay = getComputedStyle(source)
			.getPropertyValue('--wallpaper-readability-overlay')
			.trim();
		if (!photo && overlay) {
			ctx.fillStyle = overlay;
			ctx.fillRect(0, 0, texture.width, texture.height);
		}
	} else texture = source;
	if (!texture.width || !texture.height) return;
	const canvas = document.createElement('canvas');
	const scale = Math.min(1, 512 / Math.max(width, height));
	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return;
	try {
		ctx.drawImage(texture, 0, 0, canvas.width, canvas.height);
		return { texture, bounds, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height) };
	} catch {
		return;
	}
}
export type Scene = ReturnType<typeof snapshot>;

export function chooseInk(
	config: GlassConfig,
	dark: boolean,
	brightness?: number,
	previous?: boolean
) {
	const { ink, threshold } = config.adaptation;
	if (ink === 'light' || ink === 'dark') return ink === 'light';
	if (ink === 'theme' || brightness === undefined || (config.preset === 'fuyao' && dark))
		return dark;
	return useLightInk(brightness, previous, threshold);
}

export type GlassBackend = 'svg' | 'css' | 'webgl' | 'static';
const properties = [
	'base',
	'alpha',
	'blur',
	'sat',
	'contrast',
	'brightness',
	'light',
	'bevel',
	'shadow-strength',
	'radius',
	'corner'
] as const;
export function resetGlass(surface: GlassSurface) {
	surface.lens?.clear();
	surface.lens = undefined;
	const { node } = surface;
	delete node.dataset.glass;
	delete node.dataset.glassGpu;
	delete node.dataset.glassShape;
	for (const name of properties) node.style.removeProperty('--glass-' + name);
}
export function createRenderer(canvas: HTMLCanvasElement | undefined, refresh: () => void) {
	const svg = supportsSvgBackdropFilter();
	const backdrop =
		typeof CSS !== 'undefined' &&
		(CSS.supports('backdrop-filter', 'blur(1px)') ||
			CSS.supports('-webkit-backdrop-filter', 'blur(1px)'));
	let compositor: ReturnType<typeof createCompositor>;
	let failed = false;
	const regions: Region[] = [];
	let svgActive = false;
	function paint(
		surface: GlassSurface,
		rect: DOMRect,
		config: GlassConfig,
		lightInk: boolean,
		sample: ReturnType<typeof sampleGlass> | undefined,
		eligible: boolean,
		solid: boolean,
		scale?: number
	) {
		const { node } = surface;
		const mode = lightInk ? 'dark' : 'light';
		const material = config[mode];
		const { density, saturation } = glassMaterial(sample, lightInk);
		const opacity = scale ?? material.opacity;
		const strength = Math.min(1, opacity);
		const tone: Region['tone'] = [
			material.blur,
			1 + (material.saturation * saturation - 1) * strength,
			1 + (material.contrast - 1) * strength,
			1 + (material.brightness - 1) * strength
		];
		const mixed = config.adaptation.autoDensity ? density : config.adaptation.density;
		let tint = material.tint.toLowerCase();
		if (tint === '#ffffff') tint = '#f5f7fa';
		const rgb = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255);
		const extreme = lightInk ? 1 : 0;
		const secondary = !!node.querySelector(
			'[class*="text-muted-foreground"],.bottom-info-container,.sidebar-section-title,.text-zinc-500,.status-detail,[data-glass-secondary]'
		);
		const requested = solid
			? 1
			: Math.min(1, opacity * (material.thin + (material.dense - material.thin) * mixed));
		let alpha = contrastFloor(
			sample?.colors ?? [[extreme, extreme, extreme]],
			lightInk,
			tone[1],
			tone[3],
			secondary,
			rgb,
			tone[2],
			requested
		);
		// A tint too close to its foreground can never reach the required contrast.
		if (!Number.isFinite(alpha)) {
			tint = lightInk ? '#141418' : '#f5f7fa';
			alpha = 1;
		}

		const custom = node.hasAttribute('data-glass-content') && !config.shape.followComponent;
		if (custom !== node.hasAttribute('data-glass-shape'))
			node.toggleAttribute('data-glass-shape', custom);
		const vars: Record<(typeof properties)[number], string | number> = {
			base: tint,
			alpha: alpha.toFixed(4),
			blur: material.blur + 'px',
			sat: tone[1],
			contrast: tone[2],
			brightness: tone[3],
			light: material.rimLight * (lightInk ? 0.33 : 1),
			bevel: material.bevel * (lightInk ? 0.33 : 1),
			'shadow-strength': material.shadow,
			radius: config.shape.radius + 'px',
			corner: config.shape.smoothing
		};
		for (const name of properties) {
			const key = '--glass-' + name,
				value = String(vars[name]);
			if (node.style.getPropertyValue(key) !== value) node.style.setProperty(key, value);
		}
		if (node.dataset.glass !== mode) node.dataset.glass = mode;
		const lens = eligible && !solid && config.refraction.enabled && alpha < 1;
		if (lens && svg) {
			surface.lens ??= createRimLens(node, refresh);
			surface.lens.update(config.refraction);
			svgActive ||= !!node.style.getPropertyValue('--glass-lens');
		} else {
			surface.lens?.clear();
			surface.lens = undefined;
			if (
				eligible &&
				!solid &&
				!svg &&
				sample &&
				canvas &&
				!node.hasAttribute('data-glass-no-gpu') &&
				(lens || !backdrop)
			) {
				const css = getComputedStyle(node);
				if (
					css.transform === 'none' &&
					css.opacity === '1' &&
					!node.matches(':active,[data-interacting="true"]')
				) {
					const short = Math.min(rect.width, rect.height);
					const r = css.borderTopLeftRadius;
					const radius = Math.min(
						short / 2,
						(parseFloat(r) || 0) * (r.endsWith('%') ? short / 100 : 1)
					);
					regions.push({ node, rect, radius, tone });
				}
			}
		}
	}
	function finish(scene: Scene, config: GlassConfig, fresh: boolean) {
		let backend: GlassBackend = svgActive ? 'svg' : backdrop ? 'css' : 'static';
		svgActive = false;
		try {
			if (canvas && scene && regions.length && !failed) {
				if (compositor?.lost() && !compositor.waiting()) {
					compositor.destroy();
					compositor = undefined;
				}
				if (!compositor?.waiting()) {
					compositor ??= createCompositor(canvas, refresh);
					if (compositor?.draw(scene.texture, scene.bounds, regions, config.refraction, fresh))
						backend = 'webgl';
					else failed = true;
				}
			} else compositor?.clear();
		} catch {
			compositor?.clear();
			failed = true;
		}
		regions.length = 0;
		return backend;
	}
	return { paint, finish, destroy: () => compositor?.destroy() };
}
