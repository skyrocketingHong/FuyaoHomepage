import assert from 'node:assert/strict';
import test from 'node:test';

import { getPostDate, parsePostInstant } from '#site/src/lib/utils/datetime/post-date';
import { loadBlogYaml } from '#site/src/lib/utils/domain/blogYaml';

test('博客日期、无偏移时间和显式偏移统一使用 UTC 语义', () => {
	assert.equal(parsePostInstant('2024-02-29')?.toString(), '2024-02-29T00:00:00Z');
	assert.equal(parsePostInstant('2026-11-12T10:30')?.toString(), '2026-11-12T10:30:00Z');
	assert.equal(getPostDate('2026-12-03T00:30:00+08:00')?.toString(), '2026-12-02');
	assert.equal(getPostDate('2027-01-01T00:20:00+08:00')?.toString(), '2026-12-31');
	assert.equal(
		parsePostInstant('2026-11-12T10:30:45.123456789123Z')?.toString(),
		'2026-11-12T10:30:45.123456789Z'
	);
});

test('旧 YAML 时间戳可省略部分前导零并用空格分隔', () => {
	const legacy = loadBlogYaml('date: 2026-1-2 3:04:05.123456 +8');
	assert.equal(parsePostInstant(legacy.date)?.toString(), '2026-01-01T19:04:05.123456Z');
	assert.equal(parsePostInstant('2026-2-29 3:04:05 +8:00'), undefined);
});

test('未加引号的 YAML 日期由 Temporal 校验并保留原文精度', () => {
	const fields = loadBlogYaml(
		[
			'date: 2023-02-29',
			'lastmod: 2026-11-12T10:30:45.123456789Z',
			'draft: false',
			'tags: [example]'
		].join('\n')
	);
	assert.equal(fields.date, '2023-02-29');
	assert.equal(parsePostInstant(fields.date), undefined);
	assert.equal(parsePostInstant(fields.lastmod)?.toString(), '2026-11-12T10:30:45.123456789Z');
	assert.equal(fields.draft, false);
	assert.deepEqual(fields.tags, ['example']);
	for (const invalid of ['2026-11-12T10:00:60Z', '2026-11-12T10:00+24:00', null]) {
		assert.equal(parsePostInstant(invalid), undefined);
	}
});
