type Scene = { mode: string; station: unknown; dark: boolean; loaded: boolean };

/** Only a uniform top row can safely extend into Safari's status bar. */
function topColor(mode: string) {
	const sources = document.querySelectorAll<HTMLCanvasElement | HTMLImageElement>(
		mode === 'mosaic' ? '.z-background canvas:first-child' : '.z-background picture img'
	);
	const source = sources[sources.length - 1];
	if (!source) return;
	const canvas = document.createElement('canvas');
	canvas.width = 64;
	canvas.height = 1;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	try {
		const styles = getComputedStyle(document.documentElement);
		ctx.fillStyle = styles.backgroundColor;
		ctx.fillRect(0, 0, 64, 1);
		const base = ctx.getImageData(0, 0, 1, 1).data;
		if (source instanceof HTMLImageElement) {
			if (!source.complete || !source.naturalWidth) return;
			const { width, height } = source.getBoundingClientRect();
			const scale = Math.max(width / source.naturalWidth, height / source.naturalHeight);
			if (!scale) return;
			ctx.drawImage(
				source,
				(source.naturalWidth - width / scale) / 2,
				(source.naturalHeight - height / scale) / 2,
				width / scale,
				1,
				0,
				0,
				64,
				1
			);
			ctx.fillStyle = styles.getPropertyValue('--wallpaper-readability-overlay').trim();
			ctx.fillRect(0, 0, 64, 1);
		} else ctx.drawImage(source, 0, 0, source.width, 1, 0, 0, 64, 1);
		const pixels = ctx.getImageData(0, 0, 64, 1).data;
		const mean = [0, 0, 0];
		for (let i = 0; i < pixels.length; i += 4)
			for (let c = 0; c < 3; c++) mean[c] += pixels[i + c] / 64;
		if (mean.every((value, c) => Math.abs(value - base[c]) < 18)) return;
		for (let i = 0; i < pixels.length; i += 4)
			if (mean.some((value, c) => Math.abs(value - pixels[i + c]) > 30)) return;
		return 'rgb(' + mean.map(Math.round).join(' ') + ')';
	} catch {
		return;
	} // Cross-origin wallpapers may disallow canvas readback.
}

export function safariEdge(node: HTMLElement, scene: Scene) {
	const safari = CSS.supports('-webkit-touch-callout', 'none');
	if (!safari) return;
	let timer: ReturnType<typeof setTimeout>;
	let color: string | undefined;
	function show() {
		node.style.visibility = color && window.scrollY <= 0 ? 'visible' : 'hidden';
	}
	function sample() {
		clearTimeout(timer);
		color = undefined;
		show();
		if (!scene.loaded || !['mosaic', 'image'].includes(scene.mode)) return;
		timer = setTimeout(() => {
			color = topColor(scene.mode);
			node.style.backgroundColor = color ?? '';
			show();
		}, 650);
	}
	sample();
	window.addEventListener('scroll', show, { passive: true });
	window.addEventListener('resize', sample);
	return {
		update(next: Scene) {
			scene = next;
			sample();
		},
		destroy() {
			clearTimeout(timer);
			window.removeEventListener('scroll', show);
			window.removeEventListener('resize', sample);
		}
	};
}
