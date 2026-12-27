/** Public fields shared by the static exporter and the wallet. */
export interface Payment {
	name: string;
	nameZh?: string;
	nameEn?: string;
	description?: string;
	descriptionEn?: string;
	icon: string;
	url: string;
	color: string;
	mode?: 'qr' | 'both';
}

export function allowedPaymentUrl(value: unknown, icon: string): value is string {
	if (
		typeof value !== 'string' ||
		!value ||
		/[\s\\]/u.test(value) ||
		new TextEncoder().encode(value).length > 2048
	)
		return false;
	if (
		!/^(https|wxp):\/\/[^/]/i.test(value) ||
		Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
	)
		return false;
	try {
		const parsed = new URL(value);
		return (
			!!parsed.hostname &&
			!parsed.username &&
			!parsed.password &&
			(parsed.protocol === 'https:' || (parsed.protocol === 'wxp:' && icon === 'wechat'))
		);
	} catch {
		return false;
	}
}

/** Exclude disabled channels, internal identity and every unrecognized key. */
export function publicPayments(data: unknown): Payment[] {
	if (!Array.isArray(data)) throw new Error('Invalid payments list');
	const rows: Payment[] = [];
	const seen = new Set<string>();
	for (const item of data) {
		if (!item || typeof item !== 'object' || Array.isArray(item))
			throw new Error('Invalid payment row');
		if (item.enabled === false) continue;
		const { name, icon, url, color, mode } = item;
		if (
			(item.enabled !== undefined && item.enabled !== true) ||
			typeof name !== 'string' ||
			!name.trim() ||
			typeof icon !== 'string' ||
			!/^[a-z\d_-]{1,48}$/i.test(icon) ||
			typeof color !== 'string' ||
			!/^#[a-f\d]{6}$/i.test(color) ||
			!allowedPaymentUrl(url, icon) ||
			(mode !== undefined && mode !== 'both' && mode !== 'qr')
		)
			throw new Error('Invalid payment channel');
		const key = JSON.stringify([name, icon, url]);
		if (seen.has(key)) throw new Error('Duplicate payment channel');
		seen.add(key);
		const row: Payment = { name, icon, url, color };
		if (mode) row.mode = mode;
		for (const field of ['nameZh', 'nameEn', 'description', 'descriptionEn'] as const) {
			if (typeof item[field] === 'string' && item[field].trim()) row[field] = item[field].trim();
		}
		rows.push(row);
	}
	return rows;
}
