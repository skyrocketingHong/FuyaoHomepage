import type { Temporal as TemporalTypes } from '@js-temporal/polyfill';

const nativeTemporal = (globalThis as typeof globalThis & { Temporal?: typeof TemporalTypes })
	.Temporal;

export const Temporal = nativeTemporal ?? (await import('@js-temporal/polyfill')).Temporal;

export type { TemporalTypes };
