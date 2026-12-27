/** Glasswork 4f0b6744 (MIT, Kubai087). Shared by the theme, schema generator and editor. */
export const presets = ['fuyao', 'lumno', 'clear-glass', 'frosted', 'thick-slab', 'vivid'] as const;
export type Preset = (typeof presets)[number];
export const inks = ['auto', 'theme', 'light', 'dark'] as const;
export const materialRanges = {
	opacity: [0, 1.5, 0.01],
	thin: [0, 0.8, 0.01],
	dense: [0, 0.95, 0.01],
	blur: [0, 40, 0.5],
	saturation: [0, 3, 0.01],
	brightness: [0.4, 1.6, 0.01],
	contrast: [0.4, 1.6, 0.01],
	rimLight: [0, 2, 0.01],
	bevel: [0, 2.5, 0.01],
	shadow: [0, 3, 0.01]
} as const;
export const ranges = {
	...materialRanges,
	rim: [4, 96, 1],
	edge: [0, 2.5, 0.01],
	power: [1, 6, 0.1],
	density: [0, 1, 0.01],
	threshold: [0.2, 0.8, 0.01],
	radius: [0, 60, 1],
	smoothing: [0.5, 3, 0.05]
} as const;
export type Material = { tint: string } & Record<keyof typeof materialRanges, number>;
export type GlassConfig = {
	preset: Preset;
	light: Material;
	dark: Material;
	refraction: { enabled: boolean; rim: number; edge: number; power: number; dispersion: 0 };
	adaptation: {
		ink: (typeof inks)[number];
		autoDensity: boolean;
		density: number;
		threshold: number;
		legible: true;
	};
	shape: { followComponent: boolean; radius: number; smoothing: number };
};
export function presetConfig(preset: Preset): GlassConfig {
	const light = {
		tint: '#f5f7fa',
		opacity: 1,
		thin: 0.06,
		dense: 0.22,
		blur: 2,
		saturation: 1.8,
		brightness: 1.06,
		contrast: 1,
		rimLight: 1,
		bevel: 1,
		shadow: 1
	};
	const dark = {
		...light,
		tint: preset === 'fuyao' ? '#141418' : '#1e1e22',
		thin: 0.16,
		dense: 0.38,
		saturation: 1.6,
		brightness: 0.8
	};
	const refraction: GlassConfig['refraction'] = {
		enabled: true,
		rim: preset === 'fuyao' ? 44 : 40,
		edge: 1.1,
		power: 2.6,
		dispersion: 0
	};
	switch (preset) {
		case 'clear-glass':
			light.thin = light.dense = dark.thin = dark.dense = 0;
			break;
		case 'frosted':
			refraction.enabled = false;
			Object.assign(light, {
				thin: 0.42,
				dense: 0.68,
				blur: 30,
				saturation: 1.7,
				contrast: 0.6,
				brightness: 1.18,
				bevel: 0.4
			});
			Object.assign(dark, {
				thin: 0.24,
				dense: 0.48,
				blur: 30,
				saturation: 1.5,
				contrast: 0.82,
				brightness: 0.7,
				bevel: 0.4
			});
			break;
		case 'thick-slab':
			Object.assign(refraction, { rim: 64, edge: 1.6, power: 2 });
			light.rimLight = dark.rimLight = 1.4;
			light.bevel = dark.bevel = 1.8;
			break;
		case 'vivid':
			Object.assign(light, { thin: 0.03, dense: 0.14, saturation: 2.4 });
			Object.assign(dark, { thin: 0.12, dense: 0.3, saturation: 2.2 });
	}
	return {
		preset,
		light,
		dark,
		refraction,
		adaptation: { ink: 'auto', autoDensity: true, density: 0.35, threshold: 0.5, legible: true },
		shape: { followComponent: true, radius: 28, smoothing: 1.25 }
	};
}

export function switchPreset(current: GlassConfig, preset: Preset) {
	const next = presetConfig(preset);
	for (const mode of ['light', 'dark'] as const) {
		next[mode].opacity = current[mode].opacity;
		next[mode].tint = current[mode].tint;
	}
	return { ...next, adaptation: current.adaptation, shape: current.shape };
}

export const glassSchemaId = 'urn:fuyao:homepage:glass:v1';
type Rule = {
	type?: string;
	enum?: readonly string[];
	pattern?: string;
	minimum?: number;
	maximum?: number;
	const?: true | 0;
};
function rule(key: string, value: unknown): Rule {
	if (key === 'preset') return { type: 'string', enum: presets };
	if (key === 'ink') return { type: 'string', enum: inks };
	if (key === 'tint') return { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
	if (key === 'legible') return { const: true };
	if (key === 'dispersion') return { const: 0 };
	if (typeof value === 'boolean') return { type: 'boolean' };
	const [minimum, maximum] = ranges[key as keyof typeof ranges];
	return { type: 'number', minimum, maximum };
}
export function glassSchema() {
	const { preset, ...groups } = presetConfig('fuyao');
	return {
		$id: glassSchemaId,
		type: 'object',
		additionalProperties: false,
		properties: {
			preset: rule('preset', preset),
			...Object.fromEntries(
				Object.entries(groups).map(([name, group]) => [
					name,
					{
						type: 'object',
						additionalProperties: false,
						properties: Object.fromEntries(
							Object.entries(group).map(([key, value]) => [key, rule(key, value)])
						)
					}
				])
			)
		}
	};
}
export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
/** Only the known fields can reach CSS and shaders, including during raw JSON editing. */
export function resolveGlass(raw: unknown = {}): GlassConfig {
	if (!isRecord(raw)) throw new Error('glass');
	const preset = raw.preset ?? 'fuyao';
	if (!presets.some((p) => p === preset) || raw.preset === null) throw new Error('glass.preset');
	const config = presetConfig(preset as Preset);
	for (const [name, group] of Object.entries(raw)) {
		if (name === 'preset') continue;
		if (!Object.hasOwn(config, name) || !isRecord(group)) throw new Error('glass.' + name);
		const target = config[name as Exclude<keyof GlassConfig, 'preset'>];
		for (const [key, value] of Object.entries(group)) {
			const path = 'glass.' + name + '.' + key;
			if (!Object.hasOwn(target, key)) throw new Error(path);
			const r = rule(key, target[key as keyof typeof target]);
			if (
				(r.const !== undefined && value !== r.const) ||
				(r.type !== undefined && typeof value !== r.type) ||
				(r.enum && !r.enum.includes(String(value))) ||
				(r.pattern && !new RegExp(r.pattern).test(String(value))) ||
				(typeof value === 'number' &&
					(!Number.isFinite(value) || value < (r.minimum ?? 0) || value > (r.maximum ?? 0)))
			)
				throw new Error(path);
			Object.assign(target, { [key]: value });
		}
	}
	return config;
}
