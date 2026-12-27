// Sampling and adaptive density based on Glasswork adapt.js (MIT, Kubai087).
type RGB = [number, number, number];

export function sampleGlass(
	pixels: ImageData,
	rect: DOMRect,
	bounds: DOMRect,
	blackOutside = false
) {
	const colors: RGB[] = [];
	const { width, height, data } = pixels;
	for (let row = 0; row < 3; row++) {
		for (let col = 0; col < 5; col++) {
			const x = rect.left + (rect.width * (col + 0.5)) / 5 - bounds.left;
			const y = rect.top + (rect.height * (row + 0.5)) / 3 - bounds.top;
			if (blackOutside && (x < 0 || y < 0 || x >= bounds.width || y >= bounds.height)) {
				colors.push([0, 0, 0]);
				continue;
			}
			const i =
				(Math.min(height - 1, Math.max(0, Math.floor((y * height) / bounds.height))) * width +
					Math.min(width - 1, Math.max(0, Math.floor((x * width) / bounds.width)))) *
				4;
			colors.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
		}
	}
	return summarizeGlass(colors);
}

export function summarizeGlass(colors: RGB[]) {
	const values = colors.map(([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b).sort((a, b) => a - b);
	const luminance = values.slice(2, -2).reduce((sum, v) => sum + v, 0) / (values.length - 4);
	const texture = values[values.length - 1] - values[0];
	const chroma =
		colors.reduce((sum, rgb) => sum + Math.max(...rgb) - Math.min(...rgb), 0) / colors.length;
	return { luminance, texture, chroma, colors };
}

export function useLightInk(luminance: number, previous?: boolean, threshold = 0.5) {
	if (previous !== undefined && luminance >= threshold - 0.05 && luminance <= threshold + 0.05)
		return previous;
	return luminance < threshold;
}

export function glassMaterial(
	sample: ReturnType<typeof summarizeGlass> | undefined,
	lightInk: boolean
) {
	if (!sample) return { density: 1, saturation: 1 };
	const { luminance, texture, chroma } = sample;
	const x = Math.min(
		1,
		Math.max(0, lightInk ? (luminance - 0.12) / 0.4 : (0.8 - luminance) / 0.35)
	);
	const near = x * x * (3 - 2 * x);
	return {
		density: Math.min(1, 0.55 * near + 0.7 * texture + 0.3 * chroma),
		saturation: Math.max(0.45, 1 - 0.75 * chroma)
	};
}

function linear(value: number) {
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(r: number, g: number, b: number) {
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** Protect small secondary type even without blend-mode support. The mean decides
 * ink, but the two tails still count for contrast. Increase only the tint floor. */
export function contrastFloor(
	colors: RGB[],
	lightInk: boolean,
	saturation: number,
	brightness: number,
	secondary = true,
	tint: number[] = lightInk ? [20 / 255, 20 / 255, 24 / 255] : [1, 1, 1],
	contrast = 1,
	minimum = 0
) {
	let floor = minimum;

	const ink = secondary
		? lightInk
			? [235 / 255, 235 / 255, 245 / 255]
			: [16 / 255, 16 / 255, 23 / 255]
		: lightInk
			? [1, 1, 1]
			: [0, 0, 0];
	const opacity = secondary ? (lightInk ? 0.64 : 0.7) : lightInk ? 0.94 : 0.86;
	for (const rgb of colors) {
		const grey = rgb[0] * 0.213 + rgb[1] * 0.715 + rgb[2] * 0.072;
		const filtered = rgb.map((value) =>
			Math.min(
				1,
				Math.max(0, ((grey + (value - grey) * saturation - 0.5) * contrast + 0.5) * brightness)
			)
		);
		function passes(alpha: number) {
			const [r, g, b] = filtered.map((value, i) => {
				const base = value * (1 - alpha) + tint[i] * alpha;
				return lightInk ? base * 0.9 + 0.1 : base;
			});
			const bg = luminance(r, g, b) + 0.05;
			const fg =
				luminance(
					r * (1 - opacity) + ink[0] * opacity,
					g * (1 - opacity) + ink[1] * opacity,
					b * (1 - opacity) + ink[2] * opacity
				) + 0.05;
			return (lightInk ? fg / bg : bg / fg) >= 4.55;
		}
		if (passes(floor)) continue;
		if (!passes(1)) return Infinity;
		let high = 1;
		for (let i = 0; i < 8; i++) {
			const mid = (floor + high) / 2;
			if (passes(mid)) high = mid;
			else floor = mid;
		}
		floor = high;
	}
	return floor;
}
