import assert from 'node:assert/strict';
import test from 'node:test';
import {
	formatCompactAlbumDateTime,
	albumSlideSource,
	albumDevices,
	albumTrips,
	filterAlbum,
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

import type { Photo, YearGroup } from '#site/src/lib/types/album';

test('设备统计和旅行筛选沿用年度分组顺序，只包含本年可见照片', () => {
	const photo = (filename: string, model?: string): Photo => ({
		filename,
		path: filename + '.jpg',
		date: '2025-01-01',
		model
	});
	const groups: YearGroup[] = [
		{
			year: 2025,
			label: '2025',
			totalPhotos: 4,
			months: [
				{
					year: 2025,
					month: 2,
					label: '2025-02',
					photos: [photo('a', 'A'), photo('b', 'A'), photo('c')]
				},
				{ year: 2025, month: 1, label: '2025-01', photos: [photo('d', 'A')] }
			]
		}
	];
	assert.deepEqual(albumDevices(groups), [
		{
			device: 'A',
			count: 3,
			months: [
				{ year: 2025, month: 2, count: 2 },
				{ year: 2025, month: 1, count: 1 }
			]
		},
		{ device: 'Unknown', count: 1, months: [{ year: 2025, month: 2, count: 1 }] }
	]);
	const trip = {
		id: 'trip1',
		title: { zh: '甲', en: 'A' },
		start: '20241231',
		end: '20250201',
		places: [],
		photos: [photo('d'), photo('missing'), photo('a')],
		posts: []
	};
	const trips = albumTrips(groups, [
		trip,
		{ ...trip, id: 'trip2', photos: [photo('missing'), { ...photo('a'), date: '2024-01-01' }] }
	]);
	assert.equal(trips.length, 1);
	assert.deepEqual(trips[0].paths, ['/albums/2025/01/01/d', '/albums/2025/01/01/a']);
	const result = filterAlbum(groups, '', trips[0]);
	assert.deepEqual(
		result.flatMap((g) => g.months.flatMap((m) => m.photos.map((p) => p.filename))),
		['a', 'd']
	);
	assert.equal(result[0].totalPhotos, 2);
	assert.equal(filterAlbum(groups, 'A')[0].totalPhotos, 3);
	assert.equal(filterAlbum(groups, 'Unknown', trips[0]).length, 0);
	assert.equal(filterAlbum(groups, ''), groups);
});

test('相邻照片只加载缩略图，选中后读取原图，旧版无缩略图仍能浏览', () => {
	const photo: Photo = { filename: 'demo', path: '2025/01/01/demo.jpg', date: '2025-01-01' };
	assert.equal(albumSlideSource(photo, false, '/media'), '/media/photos/2025/01/01/demo.jpg');
	photo.variants = [320, 640, 1200].map((width) => ({
		path: width + '.webp',
		width,
		height: width,
		type: 'image/webp'
	}));
	assert.equal(albumSlideSource(photo, false, '/media'), '/media/thumbnails/640.webp');
	assert.equal(albumSlideSource(photo, true, '/media'), '/media/photos/2025/01/01/demo.jpg');
});
