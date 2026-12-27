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

/** 依据 WCAG 相对亮度在黑色与白色前景间选择对比度更高的一项。 */
export function paymentForeground(hex: string): '#000000' | '#ffffff' {
	const value = hex.slice(1);
	const red = Number.parseInt(value.slice(0, 2), 16) / 255;
	const green = Number.parseInt(value.slice(2, 4), 16) / 255;
	const blue = Number.parseInt(value.slice(4, 6), 16) / 255;
	const linearize = (channel: number) =>
		channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	const luminance = 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
	return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
}

/** Explicit translations win. Preserve the custom name even with a familiar icon. */
export function paymentLabel(
	payment: Pick<Payment, 'name' | 'nameZh' | 'nameEn'>,
	english: boolean,
	standardZh: string,
	standardEn: string
) {
	const translated = english ? payment.nameEn : payment.nameZh;
	if (translated) return translated;
	if (payment.name === standardZh || payment.name === standardEn)
		return english ? standardEn : standardZh;
	return payment.name;
}
