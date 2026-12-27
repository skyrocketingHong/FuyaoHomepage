import fs from 'node:fs';
import path from 'node:path';
import { dump, load } from 'js-yaml';
import { publicPayments } from '../../src/lib/utils/domain/payments.ts';

/** Strip owner-only fields from a staged copy. Never write to the source directory. */
export function filterPaymentFile(outputRoot: string) {
	const file = path.join(outputRoot, 'data', 'payments.yaml');
	if (!fs.existsSync(file)) return;
	try {
		const raw = fs.readFileSync(file, 'utf8');
		const data = load(raw) ?? [];
		const rows = publicPayments(data);
		// Even ignored YAML comments can contain private configuration details.
		const published = dump(rows, { lineWidth: -1 });
		if (raw !== published) {
			fs.chmodSync(file, 0o644);
			fs.writeFileSync(file, published);
		}
	} catch {
		throw new Error('Invalid payments.yaml. Check the channel names, URLs, colors and icons.');
	}
}
