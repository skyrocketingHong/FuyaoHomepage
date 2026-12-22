/** Only Chromium currently paints SVG references in backdrop-filter. */
export function supportsSvgBackdropFilter() {
	return (
		typeof CSS !== 'undefined' &&
		CSS.supports('backdrop-filter', 'url(#a)') &&
		/Chrom(?:e|ium)\//.test(navigator.userAgent) &&
		!/Firefox\//.test(navigator.userAgent)
	);
}

export function rimWidth(shortSide: number) {
	return Math.max(4, Math.min(44, shortSide / 3.5));
}

/**
 * Build the top-left quadrant once. CSS superellipse(k) has exponent 2^k.
 * Project onto the nearest segment of the curve, not the radius of a circle.
 */
export function rimField(radius: number, rim: number, exponent: number) {
	const curve = Array.from({ length: 65 }, (_, i) => {
		const angle = (i * Math.PI) / 128;
		return [
			radius * (1 - Math.cos(angle) ** (2 / exponent)),
			radius * (1 - Math.sin(angle) ** (2 / exponent))
		];
	});
	return (x: number, y: number) => {
		let dx = x < y ? x : 0;
		let dy = x < y ? 0 : y;
		if (x < radius && y < radius) {
			if ((1 - x / radius) ** exponent + (1 - y / radius) ** exponent > 1) return [0, 0];
			let best = Infinity;
			for (let i = 1; i < curve.length; i++) {
				const [a, b] = curve[i - 1];
				const vx = curve[i][0] - a,
					vy = curve[i][1] - b;
				const t = Math.max(0, Math.min(1, ((x - a) * vx + (y - b) * vy) / (vx * vx + vy * vy)));
				const u = x - a - t * vx,
					v = y - b - t * vy;
				if (u * u + v * v < best) {
					best = u * u + v * v;
					dx = u;
					dy = v;
				}
			}
		}
		const d = Math.hypot(dx, dy);
		if (d >= rim || !d) return [0, 0];
		const bend = 1.1 * rim * (1 - d / rim) ** 2.6;
		return [(bend * dx) / d, (bend * dy) / d];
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
async function decodeTiles(radius: number, rim: number, exponent: number, size: number) {
	const field = rimField(radius, rim, exponent);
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

function makeFilter(urls: string[], rim: number) {
	const id = 'fuyao-rim-' + ++serial;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('aria-hidden', 'true');
	svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none';
	// Cap the red/blue separation on broad rims to keep fine texture sharp.
	const offset = 1.1 * rim;
	const split = Math.min(0.15, 1.5 / offset);
	const passes = [1 + split, 1, 1 - split].map((factor, channel) => {
		const matrix = Array(20).fill(0);
		matrix[channel * 6] = matrix[18] = 1;
		return `<feDisplacementMap in="SourceGraphic" in2="rim" scale="${2 * offset * factor}" xChannelSelector="R" yChannelSelector="G"/>
			<feColorMatrix values="${matrix.join(' ')}" result="c${channel}"/>`;
	});
	// URLs are exclusively locally generated PNGs. Recenter byte 128 to exactly 0.5.
	svg.innerHTML = `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB">
		<feFlood flood-color="#808000" result="flat"/>
		${urls.map((url, i) => `<feImage preserveAspectRatio="none" href="${url}" result="tile${i}"/>`).join('')}
		<feMerge><feMergeNode in="flat"/>${urls.map((_, i) => `<feMergeNode in="tile${i}"/>`).join('')}</feMerge>
		<feComponentTransfer result="rim">
			<feFuncR type="linear" slope="${255 / 254}" intercept="${-1 / 254}"/>
			<feFuncG type="linear" slope="${255 / 254}" intercept="${-1 / 254}"/>
		</feComponentTransfer>
		${passes.join('')}
		<feBlend in="c0" in2="c1" mode="screen" result="rg"/>
		<feBlend in="rg" in2="c2" mode="screen"/>
	</filter>`;
	const filter = svg.querySelector('filter')!;
	const tiles = svg.querySelectorAll('feImage');
	return {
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
export function createRimLens(node: HTMLElement) {
	let filter: ReturnType<typeof makeFilter> | undefined;
	let current = '';
	let revision = 0;
	let active = false;
	let width = 0,
		height = 0;
	function clear() {
		revision++;
		node.style.removeProperty('--glass-lens');
		filter?.svg.remove();
		filter = undefined;
		current = '';
	}
	function update(enabled: boolean) {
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
			style.translate !== 'none' ||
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
		const radius = Math.min(
			short / 2,
			cssRadius.endsWith('%') ? (short * parseFloat(cssRadius)) / 100 : parseFloat(cssRadius) || 0
		);
		const shape =
			style.getPropertyValue('corner-top-left-shape') || style.getPropertyValue('corner-shape');
		const exponent = shape.includes('squircle')
			? 4
			: 2 ** Number(shape.match(/superellipse\(([\d.]+)\)/)?.[1] ?? 1);
		const rim = rimWidth(short);
		const size = Math.min(Math.floor(short / 2), Math.ceil(Math.max(radius, rim)));
		const key = [radius, rim, exponent].join('/');
		const changed = w !== width || h !== height;
		width = w;
		height = h;
		if (current === key) {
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
			ready = decodeTiles(radius, rim, exponent, size);
			maps.set(key, ready);
		}
		void ready
			.then((urls) => {
				if (revision !== request || !node.isConnected) return;
				filter = makeFilter(urls, rim);
				filter.resize(width, height, size);
				document.body.append(filter.svg);
				update(active);
			})
			.catch(() => {
				maps.delete(key);
				if (revision === request) clear();
			});
	}
	return { update, clear };
}
