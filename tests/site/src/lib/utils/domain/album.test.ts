import assert from 'node:assert/strict';
import test from 'node:test';
import {
	formatCompactAlbumDateTime,
	getAlbumPhotoDate,
	getAlbumPhotoPath
} from '#site/src/lib/utils/domain/album';

test('相册深链接和月份按 UTC，拍摄时间可按浏览器时区展示', () => {
	const photo = { date: '2026-01-01T00:05:12+08:00', filename: 'fixture' };
	assert.equal(getAlbumPhotoDate(photo.date).month, 12);
	assert.equal(getAlbumPhotoPath(photo), '/albums/2025/12/31/fixture');
	assert.equal(formatCompactAlbumDateTime(photo.date), '2025.12.31 16:05');
	assert.equal(formatCompactAlbumDateTime(photo.date, 'Asia/Shanghai'), '2026.01.01 00:05');
});

test('兼容只包含日期的相册记录', () => {
	const photo = { date: '2024-02-29', filename: 'fixture' };
	assert.equal(getAlbumPhotoPath(photo), '/albums/2024/02/29/fixture');
	assert.equal(formatCompactAlbumDateTime(photo.date, 'America/Los_Angeles'), '2024.02.29 00:00');
});
