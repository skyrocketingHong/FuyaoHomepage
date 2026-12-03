import assert from 'node:assert/strict';
import test from 'node:test';

import {
	formatDate,
	formatDuration,
	formatWeekday,
	getMonthLabel,
	isRecent
} from '#site/src/lib/utils/datetime/date';
import { Temporal } from '#site/src/lib/utils/datetime/temporal';

test('日历日期在 UTC 以西保持原日，时间戳按本地时区展示', () => {
	const previousTimeZone = process.env.TZ;
	process.env.TZ = 'America/Los_Angeles';
	try {
		assert.equal(formatDate('2024-02-29', 'zh-CN'), '2024年02月29日');
		assert.equal(formatDate('2024-02-29', 'en-US'), 'February 29, 2024');
		assert.equal(formatDate('2024-02-29T00:30:00Z', 'en-US'), 'February 28, 2024');
		assert.equal(formatDate('2023-02-29'), '');
	} finally {
		if (previousTimeZone === undefined) delete process.env.TZ;
		else process.env.TZ = previousTimeZone;
	}
});

test('近期标记按自然日计算，在七天边界和未来日期不显示', (context) => {
	context.mock.method(Temporal.Now, 'plainDateISO', () => Temporal.PlainDate.from('2026-03-10'));

	assert.equal(isRecent('2026-03-04'), true);
	assert.equal(isRecent('2026-03-03'), false);
	assert.equal(isRecent('2026-03-11'), false);
});

test('月份、活动图星期和累计时长保持双语短写', () => {
	assert.equal(getMonthLabel(2026, 3, 'zh-CN'), '2026年03月');
	assert.equal(getMonthLabel(2026, 3, 'en-US'), 'Mar 2026');
	assert.equal(formatWeekday('2026-03-09', 'zh-CN'), '一');
	assert.equal(formatWeekday('2026-03-09', 'en-US'), 'Mo');
	assert.equal(formatDuration(30 * 3600 + 119.9, 'zh-CN'), '30小时1分');
	assert.equal(formatDuration(30 * 3600 + 119.9, 'en-US'), '30h\u00A01m');
});
