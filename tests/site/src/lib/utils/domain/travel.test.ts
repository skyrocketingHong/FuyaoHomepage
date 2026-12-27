import assert from 'node:assert/strict';
import test from 'node:test';
import { filterTrips, relatedTrips, type Trip } from '#site/src/lib/utils/domain/travel';

test('跨年、所属城市、地点和文章反向关联共用同一记录', () => {
	const trip: Trip = {
		id: 'one',
		title: { zh: '雪', en: 'Snow' },
		start: '2026-12-30',
		end: '2027-01-01',
		places: ['peak'],
		photos: [{ filename: 'top', date: '2026-12-31' }],
		posts: [{ path: 'tech/winter', title: 'Snow' }]
	};
	const next = { ...trip, id: 'two', start: '2027-01-01', places: ['bay'], posts: [], photos: [] };
	const source = [trip, next],
		parents = new Map([['peak', 'city']]);
	assert.deepEqual(filterTrips(source, '2027', '', parents), [next, trip]);
	assert.deepEqual(filterTrips(source, '2027', 'city', parents), [trip]);
	assert.deepEqual(filterTrips(source, '2025', 'city', parents), []);
	assert.deepEqual(filterTrips(source, '', '', parents, 'bay'), [next]);
	assert.deepEqual(relatedTrips(source, '/albums/2026/12/31/top'), [trip]);
	assert.deepEqual(relatedTrips(source, undefined, 'tech/winter'), [trip]);
	assert.deepEqual(relatedTrips(source, '/albums/2025/12/31/top'), []);
	assert.deepEqual(source, [trip, next]);
});
