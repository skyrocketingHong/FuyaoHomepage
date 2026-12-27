import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { assertPublicLocations, assertPublicAlbums } from '#site/scripts/lib/public-library';

test('管理端原始关联和私密相册不能直接交给静态发布脚本', (t) => {
	const root = mkdtempSync(path.join(tmpdir(), 'album-input-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	writeFileSync(path.join(root, 'footprints.yaml'), 'cities: []\n_fuyaoTrips: []');
	writeFileSync(
		path.join(root, '2027.json'),
		JSON.stringify({ photos: [{ publication: 'hidden' }] })
	);
	assert.throws(() => assertPublicLocations(root));
	assert.throws(() => assertPublicAlbums(root));
	writeFileSync(path.join(root, 'footprints.yaml'), 'cities: []\ntrips: []');
	writeFileSync(path.join(root, '2027.json'), JSON.stringify({ photos: [{ publicCopy: true }] }));
	assert.doesNotThrow(() => assertPublicLocations(root));
	assert.doesNotThrow(() => assertPublicAlbums(root));
});
