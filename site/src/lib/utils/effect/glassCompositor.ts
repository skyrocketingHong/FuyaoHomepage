/** Glasswork refract.js (MIT, Kubai087). One transparent layer and one scissored
 * draw per visible surface. Source pixels are already cropped to the viewport. */
import type { GlassConfig } from './glassConfig';
import { rimWidth } from './liquidGlass';
export interface Region {
	node: HTMLElement;
	rect: DOMRect;
	radius: number;
	tone: [number, number, number, number];
}
const VERTEX_SHADER = `#version 300 es

void main() {
	vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const REGION_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uScale;
uniform vec4 uRect;
uniform vec4 uShape;
uniform vec4 uTone;
out vec4 outColor;

// Signed distance to a rounded box (negative inside).
float box(vec2 p, vec2 hb, float r) {
  vec2 q = abs(p) - hb + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// The wallpaper at a point in CSS pixels, laid out as object-fit: cover.
vec3 scene(vec2 p) {
  return texture(uTex, clamp(p * uScale / uRes, 0.0, 1.0)).rgb;
}

// A small Gaussian blur of the given radius (CSS blur's standard
// deviation), from 12 samples on a spiral.
vec3 blurred(vec2 p, float radius) {
  if (radius < 0.6) return scene(p);
  vec3 sum = scene(p);
  float total = 1.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float d = radius * 2.2 * sqrt((fi + 0.5) / 12.0);
    float a = fi * 2.39996;
    float w = exp(-(d * d) / (2.0 * radius * radius));
    sum += scene(p + vec2(cos(a), sin(a)) * d) * w;
    total += w;
  }
  return sum / total;
}

vec3 saturateBy(vec3 c, float s) {
  return vec3(
    (0.213 + 0.787 * s) * c.r + (0.715 - 0.715 * s) * c.g + (0.072 - 0.072 * s) * c.b,
    (0.213 - 0.213 * s) * c.r + (0.715 + 0.285 * s) * c.g + (0.072 - 0.072 * s) * c.b,
    (0.213 - 0.213 * s) * c.r + (0.715 - 0.715 * s) * c.g + (0.072 + 0.928 * s) * c.b);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec4 rect = uRect;
  vec2 hb = rect.zw * 0.5;
  vec2 local = p - rect.xy - hb;
  float radius = min(uShape.x, min(hb.x, hb.y));
  float d = box(local, hb, radius);
  if (d > 0.5) discard;
  // Inward, across the rim.
  float e = 0.5;
  vec2 grad = vec2(
    box(local + vec2(e, 0.0), hb, radius) - box(local - vec2(e, 0.0), hb, radius),
    box(local + vec2(0.0, e), hb, radius) - box(local - vec2(0.0, e), hb, radius));
  vec2 inward = -grad / max(length(grad), 1e-5);
  float rim = uShape.y;
  float depth = clamp(-d / rim, 0.0, 1.0);
  float amount = uShape.z * rim * pow(1.0 - depth, uShape.w);
  vec4 tone = uTone;
  vec3 c = saturateBy(blurred(p + inward * amount, tone.x), tone.y);
  c = (c - 0.5) * tone.z + 0.5;
  c *= tone.w;

  float a = clamp(0.5 - d * uScale, 0.0, 1.0);
  outColor = vec4(clamp(c, 0.0, 1.0) * a, a);

}`;
interface ShaderProgram {
	program: WebGLProgram;
	uniforms: Record<string, WebGLUniformLocation | null>;
}

function compileShader(
	gl: WebGL2RenderingContext,
	type: number,
	source: string
): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error('[GlassCompositor] shader compile failed:', gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

function createProgram(
	gl: WebGL2RenderingContext,
	fragmentSource: string,
	uniformNames: string[]
): ShaderProgram | null {
	const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
	const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
	if (!vs || !fs) {
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		return null;
	}
	const program = gl.createProgram();
	if (!program) {
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		return null;
	}
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	gl.deleteShader(vs);
	gl.deleteShader(fs);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		console.error('[GlassCompositor] program link failed:', gl.getProgramInfoLog(program));
		gl.deleteProgram(program);
		return null;
	}
	const uniforms: Record<string, WebGLUniformLocation | null> = {};
	for (const name of uniformNames) {
		uniforms[name] = gl.getUniformLocation(program, name);
	}
	return { program, uniforms };
}

function createTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
	const tex = gl.createTexture();
	if (!tex) return null;
	gl.bindTexture(gl.TEXTURE_2D, tex);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	return tex;
}

export function createCompositor(canvas: HTMLCanvasElement, refresh: () => void) {
	const gl = canvas.getContext('webgl2', {
		alpha: true,
		premultipliedAlpha: true,
		antialias: false
	});
	if (!gl) return;
	const shader = createProgram(gl, REGION_FRAGMENT, ['uRes', 'uScale', 'uRect', 'uShape', 'uTone']);
	if (!shader) return;
	const texture = createTexture(gl);
	if (!texture) {
		gl.deleteProgram(shader.program);
		return;
	}
	const { program, uniforms: u } = shader;
	let sourceWidth = 0,
		sourceHeight = 0;
	let lastSource: HTMLCanvasElement | undefined;
	let previous = '';
	let active: HTMLElement[] = [];
	function clear() {
		canvas.hidden = true;
		for (const node of active) delete node.dataset.glassGpu;
		active = [];
		previous = '';
	}
	function lost(event: Event) {
		event.preventDefault();
		clear();
		refresh();
	}
	canvas.addEventListener('webglcontextlost', lost);
	canvas.addEventListener('webglcontextrestored', refresh);
	return {
		clear,
		waiting: () => gl.isContextLost(),
		lost: () => !gl.isProgram(program),
		draw(
			source: HTMLCanvasElement,
			bounds: DOMRect,
			regions: Region[],
			lens: GlassConfig['refraction'],
			fresh: boolean
		) {
			if (!regions.length || !bounds.width || !bounds.height || gl.isContextLost()) {
				clear();
				return false;
			}
			const scale = Math.min(devicePixelRatio || 1, 1.5);
			const width = Math.round(bounds.width * scale),
				height = Math.round(bounds.height * scale);
			const geometry = JSON.stringify([
				width,
				height,
				bounds.left,
				bounds.top,
				lens,
				...regions.map(({ rect, radius, tone }) => [
					rect.left,
					rect.top,
					rect.width,
					rect.height,
					radius,
					...tone
				])
			]);
			if (
				!fresh &&
				source === lastSource &&
				previous === geometry &&
				regions.every((r, i) => r.node === active[i])
			)
				return true;
			if (canvas.width !== width) canvas.width = width;
			if (canvas.height !== height) canvas.height = height;
			gl.viewport(0, 0, width, height);
			gl.useProgram(program);
			gl.bindTexture(gl.TEXTURE_2D, texture);
			if (source.width !== sourceWidth || source.height !== sourceHeight) {
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
				sourceWidth = source.width;
				sourceHeight = source.height;
			} else if (fresh || source !== lastSource) {
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
			}
			lastSource = source;
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.uniform2f(u.uRes, width, height);
			gl.uniform1f(u.uScale, scale);
			gl.enable(gl.SCISSOR_TEST);
			for (const { rect, radius, tone } of regions) {
				const x = rect.left - bounds.left,
					y = rect.top - bounds.top;
				const rim = rimWidth(Math.min(rect.width, rect.height), lens.rim);
				gl.scissor(
					Math.floor(x * scale),
					height - Math.ceil((y + rect.height) * scale),
					Math.ceil(rect.width * scale) + 1,
					Math.ceil(rect.height * scale) + 1
				);
				gl.uniform4f(u.uRect, x, y, rect.width, rect.height);
				gl.uniform4f(u.uShape, radius, rim, lens.enabled ? lens.edge : 0, lens.power);
				gl.uniform4f(u.uTone, ...tone);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
			gl.disable(gl.SCISSOR_TEST);
			if (gl.getError() !== gl.NO_ERROR) {
				clear();
				return false;
			}
			previous = geometry;
			const next = regions.map((r) => r.node);
			for (const node of active) if (!next.includes(node)) delete node.dataset.glassGpu;
			for (const node of next) if (!node.dataset.glassGpu) node.dataset.glassGpu = 'true';
			active = next;
			canvas.hidden = false;
			return true;
		},
		destroy() {
			clear();
			canvas.removeEventListener('webglcontextlost', lost);
			canvas.removeEventListener('webglcontextrestored', refresh);
			gl.deleteTexture(texture);
			gl.deleteProgram(program);
		}
	};
}
