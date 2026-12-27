/** Contour displacement from Glasswork lens.js (MIT, Kubai087), with shared tile caching. */
import type { GlassConfig } from './glassConfig';
type Lens = GlassConfig['refraction'];
/** Only Chromium currently paints SVG references in backdrop-filter. */
export function supportsSvgBackdropFilter() {
	return (
		typeof CSS !== 'undefined' &&
		CSS.supports?.('backdrop-filter', 'url(#a)') &&
		/Chrom(?:e|ium)\//.test(navigator.userAgent) &&
		!/Firefox\//.test(navigator.userAgent)
	);
}

export function rimWidth(shortSide: number, maximum = 44) {
	return Math.max(4, Math.min(maximum, shortSide / 3.5));
}

// How much of the rim's bend a point keeps, `depth` of the way across it.
function rimStrength(depth: number, power: number) {
	return depth >= 1 ? 0 : (1 - Math.max(0, depth)) ** power;
}

// The rim's contours run from the outline (depth 0) to the rim's inner edge
// (depth 1), each the outline inset by that share of the rim. A corner
// tighter than the rim widens its inner contours toward one as wide as the
// rim, so the bend turns the corner smoothly instead of snapping along the
// diagonal (a seam the color split would light).
function contourRadius(depth: number, radius: number, bezel: number) {
	if (radius >= bezel) return radius - depth * bezel;
	return (1 - depth) * (radius + (bezel - radius) * depth * (2 - depth));
}

function isWithinContour(
	x: number,
	y: number,
	depth: number,
	radius: number,
	bezel: number,
	corner: number
) {
	const inset = depth * bezel;
	if (x < inset || y < inset) return false;
	const curve = contourRadius(depth, radius, bezel);
	const center = inset + curve;
	if (x >= center || y >= center) return true;
	return ((center - x) / curve) ** corner + ((center - y) / curve) ** corner <= 1;
}

// The inward bend at a point `x` and `y` from a corner's two edges.
function bendNearCorner(
	x: number,
	y: number,
	radius: number,
	bezel: number,
	corner: number,
	power: number
) {
	if (isWithinContour(x, y, 1, radius, bezel, corner)) return [0, 0];
	let depth = 0;
	if (isWithinContour(x, y, 0, radius, bezel, corner)) {
		// The contours are nested, so the depth a point lies at is found by halving.
		let low = 0;
		let high = 1;
		// 14 halvings place a point within 1/16000 of the rim: finer than a pixel.
		for (let step = 0; step < 14; step += 1) {
			const middle = (low + high) / 2;
			if (isWithinContour(x, y, middle, radius, bezel, corner)) low = middle;
			else high = middle;
		}
		depth = low;
	}
	const strength = rimStrength(depth, power);
	const curve = contourRadius(depth, radius, bezel);
	const center = depth * bezel + curve;
	if (x < center && y < center && curve > 0) {
		// Across the corner's curve: along its normal.
		const nx = Math.max(0, (center - x) / curve) ** (corner - 1);
		const ny = Math.max(0, (center - y) / curve) ** (corner - 1);
		const length = Math.hypot(nx, ny) || 1;
		return [(nx / length) * strength, (ny / length) * strength];
	}
	return x < y ? [strength, 0] : [0, strength];
}

export function rimField(radius: number, rim: number, exponent: number, power = 2.6) {
	return (x: number, y: number) => {
		if (!isWithinContour(x, y, 0, radius, rim, exponent)) return [0, 0];
		// Flat strips have an analytic depth and stretch without seams.
		const [dx, dy] =
			Math.max(x, y) >= Math.max(radius, rim)
				? x < y
					? [rimStrength(x / rim, power), 0]
					: [0, rimStrength(y / rim, power)]
				: bendNearCorner(x, y, radius, rim, exponent, power);
		return [1.1 * rim * dx, 1.1 * rim * dy];
	};
}
const maps = new Map<string, Promise<string[]>>();
const slices = [
	[0, 0],
	[1, 0],
	[2, 0],
	[0, 1],
	[2, 1],
	[0, 2],
	[1, 2],
	[2, 2]
];

/** The four 1px strips stretch along the edge only. Corners never stretch. */
async function decodeTiles(
	radius: number,
	rim: number,
	exponent: number,
	size: number,
	power: number
) {
	const field = rimField(radius, rim, exponent, power);
	const canvas = document.createElement('canvas');
	const context = canvas.getContext('2d')!;
	return Promise.all(
		slices.map(async ([col, row]) => {
			const w = (canvas.width = col === 1 ? 1 : size);
			const h = (canvas.height = row === 1 ? 1 : size);
			const pixels = context.createImageData(w, h);
			for (let y = 0; y < h; y++) {
				for (let x = 0; x < w; x++) {
					const [dx, dy] = field(col === 1 ? size + 1 : x + 0.5, row === 1 ? size + 1 : y + 0.5);
					const offset = ((row === 2 ? h - y - 1 : y) * w + (col === 2 ? w - x - 1 : x)) * 4;
					pixels.data[offset] = 128 + ((1 - col) * 127 * dx) / (1.1 * rim);
					pixels.data[offset + 1] = 128 + ((1 - row) * 127 * dy) / (1.1 * rim);
					pixels.data[offset + 3] = 255;
				}
			}
			context.putImageData(pixels, 0, 0);
			const image = new Image();
			image.src = canvas.toDataURL();
			await image.decode();
			return image.src;
		})
	);
}

let serial = 0;

function makeFilter(urls: string[]) {
	const id = 'fuyao-rim-' + ++serial;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('aria-hidden', 'true');
	svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
	// URLs are exclusively locally generated PNGs. Recenter byte 128 to exactly 0.5.
	svg.innerHTML = `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB">
		<feFlood flood-color="#808000" result="flat"/>
		${urls.map((url, i) => `<feImage preserveAspectRatio="none" href="${url}" result="tile${i}"/>`).join('')}
		<feMerge><feMergeNode in="flat"/>${urls.map((_, i) => `<feMergeNode in="tile${i}"/>`).join('')}</feMerge>
		<feComponentTransfer result="rim">
			<feFuncR type="linear" slope="${255 / 254}" intercept="${-1 / 254}"/>
			<feFuncG type="linear" slope="${255 / 254}" intercept="${-1 / 254}"/>
		</feComponentTransfer>
		<feDisplacementMap in="SourceGraphic" in2="rim" scale="0" xChannelSelector="R" yChannelSelector="G"/>
 </filter>`;
	const filter = svg.querySelector('filter')!;
	const tiles = svg.querySelectorAll('feImage');
	const displacement = filter.querySelector('feDisplacementMap')!;
	return {
		scale(value: number) {
			if (displacement.getAttribute('scale') !== String(value))
				displacement.setAttribute('scale', String(value));
		},
		svg,
		url: `url(#${id})`,
		resize(width: number, height: number, size: number) {
			filter.setAttribute('width', String(width));
			filter.setAttribute('height', String(height));
			tiles.forEach((tile, i) => {
				const [col, row] = slices[i];
				tile.setAttribute('x', String([0, size, width - size][col]));
				tile.setAttribute('y', String([0, size, height - size][row]));
				tile.setAttribute('width', String(col === 1 ? width - 2 * size : size));
				tile.setAttribute('height', String(row === 1 ? height - 2 * size : size));
			});
		}
	};
}

/** Each surface owns its filter. Resizing only repositions decoded map tiles. */
export function createRimLens(node: HTMLElement, readyToPaint: () => void) {
	let filter: ReturnType<typeof makeFilter> | undefined;
	let current = '';
	let revision = 0;
	let active = false;
	let latest: Lens;
	let width = 0,
		height = 0;
	function clear() {
		revision++;
		node.style.removeProperty('--glass-lens');
		filter?.svg.remove();
		filter = undefined;
		current = '';
	}
	function update(options: Lens) {
		latest = options;
		const enabled = options.enabled;
		active = enabled;
		if (!enabled) {
			node.style.removeProperty('--glass-lens');
			return;
		}
		const style = getComputedStyle(node);
		const w = node.offsetWidth,
			h = node.offsetHeight;
		const short = Math.min(w, h);
		if (
			short < 32 ||
			style.willChange !== 'auto' ||
			style.transform !== 'none' ||
			(style.translate && style.translate !== 'none') ||
			style.scale !== 'none' ||
			style.rotate !== 'none' ||
			style.filter !== 'none' ||
			style.animationName !== 'none' ||
			node.closest('[role="menu"], [popover], .drawer-panel, .photo-lightbox-stage') ||
			Number(style.opacity) < 1 ||
			style.position === 'fixed' ||
			style.position === 'sticky' ||
			node.matches(':active, [data-interacting="true"]')
		) {
			node.style.removeProperty('--glass-lens');
			return;
		}
		const cssRadius = style.borderTopLeftRadius;
		const radius = Math.floor(
			Math.min(
				short / 2,
				cssRadius.endsWith('%') ? (short * parseFloat(cssRadius)) / 100 : parseFloat(cssRadius) || 0
			)
		);
		const shape =
			style.getPropertyValue('corner-top-left-shape') || style.getPropertyValue('corner-shape');
		const exponent = shape.includes('squircle')
			? 4
			: 2 ** Number(shape.match(/superellipse\(([\d.]+)\)/)?.[1] ?? 1);
		const rim = Math.round(rimWidth(short, options.rim));
		const size = Math.min(Math.floor(short / 2), Math.ceil(Math.max(radius, rim)));
		const key = [radius, rim, exponent, options.power].join('/');
		const changed = w !== width || h !== height;
		width = w;
		height = h;
		if (current === key) {
			filter?.scale(2 * rim * options.edge);
			if (filter && changed) filter.resize(w, h, size);
			if (filter && node.style.getPropertyValue('--glass-lens') !== filter.url)
				node.style.setProperty('--glass-lens', filter.url);
			return;
		}
		clear();
		current = key;
		const request = revision;
		let ready = maps.get(key);
		if (!ready) {
			if (maps.size >= 48) maps.delete(maps.keys().next().value!);
			ready = decodeTiles(radius, rim, exponent, size, options.power);
			maps.set(key, ready);
		}
		void ready
			.then((urls) => {
				if (revision !== request || !node.isConnected) return;
				filter = makeFilter(urls);
				filter.resize(width, height, size);
				document.body.append(filter.svg);
				if (active) {
					update(latest);
					readyToPaint();
				}
			})
			.catch(() => {
				maps.delete(key);
				if (revision === request) clear();
			});
	}
	return { update, clear };
}
