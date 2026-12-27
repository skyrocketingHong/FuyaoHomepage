import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { load, dump } from 'js-yaml';
import {
	publicPayments,
	paymentForeground,
	paymentLabel
} from '#site/src/lib/utils/domain/payments';
import { filterPaymentFile } from '#site/scripts/lib/public-payments';

const row = { name: 'Demo', icon: 'wechat', color: '#aabbcc', url: 'wxp://synthetic' };
test('payment snapshots expose only enabled fields and no source comments', () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pay-'));
	try {
		fs.mkdirSync(path.join(dir, 'data'));
		const dest = path.join(dir, 'data/payments.yaml');
		fs.writeFileSync(
			dest,
			'# private\n' +
				dump([
					{ ...row, _fuyaoUuid: 'private', extra: 'private' },
					{ ...row, enabled: false, url: 'https://example.org/private' }
				])
		);
		filterPaymentFile(dir);
		const output = fs.readFileSync(dest, 'utf8');
		assert.doesNotMatch(output, /private/);
		assert.deepEqual(load(output), [row]);
		filterPaymentFile(dir);
		assert.equal(fs.readFileSync(dest, 'utf8'), output);
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});
test('payment inputs reject executable schemes, credentials and duplicates', () => {
	for (const url of [
		'//example.org',
		'javascript:alert(1)',
		'data:,a',
		'http://example.org',
		'https://x:y@example.org',
		'https://example.org\\q',
		'https://example.org/\n'
	]) {
		assert.throws(() => publicPayments([{ ...row, url }]));
	}
	assert.throws(() => publicPayments([row, row]));
	assert.throws(() => publicPayments([{ ...row, icon: 'qq' }]));
	assert.equal(publicPayments([{ ...row, url: 'https://example.org', mode: 'qr' }])[0].mode, 'qr');
});

test('custom labels survive icon selection and optional translation overrides', () => {
	assert.equal(paymentLabel(row, false, '微信支付', 'WeChat Pay'), 'Demo');
	assert.equal(
		paymentLabel({ ...row, name: 'WeChat Pay' }, false, '微信支付', 'WeChat Pay'),
		'微信支付'
	);
	assert.equal(
		paymentLabel({ ...row, nameEn: 'Support' }, true, '微信支付', 'WeChat Pay'),
		'Support'
	);
});
test('brand foreground meets 4.5:1 across the grayscale range', () => {
	for (let i = 0; i <= 255; i++) {
		const hex = '#' + i.toString(16).padStart(2, '0').repeat(3);
		const channel = i / 255;
		const l = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
		const contrast = paymentForeground(hex) === '#000000' ? (l + 0.05) / 0.05 : 1.05 / (l + 0.05);
		assert.ok(contrast >= 4.5);
	}
});
