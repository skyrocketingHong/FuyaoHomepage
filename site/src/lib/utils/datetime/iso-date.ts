import { Temporal } from './temporal.ts';

/** 检查对应真实 ISO 自然日的 YYYY-MM-DD 字符串。 */
export function isIsoDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	try {
		Temporal.PlainDate.from(value);
		return true;
	} catch {
		return false;
	}
}
