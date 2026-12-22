import assert from 'node:assert/strict';
import test from 'node:test';
import { rimField, rimWidth } from '#site/src/lib/utils/effect/liquidGlass';
import {
	contrastFloor,
	glassMaterial,
	sampleGlass,
	summarizeGlass,
	useLightInk
} from '#site/src/lib/utils/effect/glassMaterial';

test('折射仅作用于边缘，连续圆角与圆弧沿各自的法线向内采样', () => {
	assert.equal(rimWidth(10), 4);
	assert.equal(rimWidth(70), 20);
	assert.equal(rimWidth(200), 44);
	const round = rimField(24, 44, 2);
	const continuous = rimField(24, 44, 4);
	assert.deepEqual(round(44, 80), [0, 0]);
	assert.deepEqual(continuous(90, 90), [0, 0]);
	assert.deepEqual(round(50, 1), [0, 1.1 * 44 * (1 - 1 / 44) ** 2.6]);
	assert.deepEqual(round(5, 5), [0, 0]);
	const [x, y] = continuous(5, 5);
	assert(x > 0 && y > 0);
	assert(Math.abs(x - y) < 1.5);
	for (let a = 0.5; a < 44; a++) {
		for (let b = 0.5; b < 44; b++) {
			const [dx, dy] = continuous(a, b);
			assert(Number.isFinite(dx + dy));
			assert(Math.hypot(dx, dy) <= 1.1 * 44);
			assert(a + dx * 1.15 >= 0 && b + dy * 1.15 >= 0);
		}
	}
});

test('按 5 × 3 采样，剔除亮暗极值，保留纹理与滞回', () => {
	const data = new Uint8ClampedArray(15 * 4);
	for (let i = 0; i < 15; i++) {
		const value = i < 2 ? 0 : i >= 13 ? 255 : 120;
		data.set([value, value, value, 255], 4 * i);
	}
	const rect = { width: 100, height: 60, left: 10, top: 50 } as DOMRect;
	const sample = sampleGlass({ width: 5, height: 3, data } as ImageData, rect, rect);
	assert.equal(sample.colors.length, 15);
	assert(Math.abs(sample.luminance - 120 / 255) < 1e-6);
	assert(Math.abs(sample.texture - 1) < 1e-6);
	assert.equal(sample.chroma, 0);
	assert.equal(useLightInk(0.49), true);
	assert.equal(useLightInk(0.5), false);
	assert.equal(useLightInk(0.45, false), false);
	assert.equal(useLightInk(0.55, true), true);
	assert.equal(useLightInk(0.56, true), false);
	assert.equal(useLightInk(0.44, false), true);
	assert.equal(glassMaterial(summarizeGlass(Array(15).fill([1, 0, 0])), false).saturation, 0.45);
	assert.deepEqual(glassMaterial(undefined, true), { density: 1, saturation: 1 });
});

test('默认浓度下，最暗、最亮及高反差背景均保留次级文字的 4.5:1 对比度', () => {
	const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	const lum = ([r, g, b]: number[]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
	const busy = Array.from({ length: 15 }, (_, i): [number, number, number] => [
		i % 2,
		(i >> 1) % 2,
		(i >> 2) % 2
	]);
	for (const colors of [Array(15).fill([0, 0, 0]), Array(15).fill([1, 1, 1]), busy]) {
		for (const [light, thin, dense, vivid, brightness] of [
			[false, 0.06, 0.22, 1.8, 1.06],
			[true, 0.1, 0.3, 1.7, 0.85],
			[true, 0.16, 0.38, 1.6, 0.8]
		] as const) {
			const { density, saturation } = glassMaterial(summarizeGlass(colors), light);
			const alpha = Math.max(
				thin + (dense - thin) * density,
				contrastFloor(colors, light, vivid * saturation, brightness)
			);
			assert(alpha >= thin && alpha <= 1);
			for (const rgb of colors as number[][]) {
				const luma = rgb[0] * 0.213 + rgb[1] * 0.715 + rgb[2] * 0.072;
				const bg = rgb.map((v, i) => {
					const scene = Math.min(
						1,
						Math.max(0, luma + (v - luma) * vivid * saturation) * brightness
					);
					const tint = light ? [20, 20, 24][i] / 255 : 1;
					const base = scene * (1 - alpha) + tint * alpha;
					return light ? base * 0.9 + 0.1 : base;
				});
				const fg = bg.map((v, i) =>
					light
						? 0.36 * v + (0.64 * [235, 235, 245][i]) / 255
						: 0.3 * v + (0.7 * [16, 16, 23][i]) / 255
				);
				const ratio = (lum(fg) + 0.05) / (lum(bg) + 0.05);
				assert(Math.max(ratio, 1 / ratio) >= 4.5);
			}
		}
	}
});
