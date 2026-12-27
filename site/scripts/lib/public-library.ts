import fs from 'node:fs';
import path from 'node:path';
import { load } from 'js-yaml';

/** Raw library records are never valid input to a standalone static release. */
export function assertPublicLocations(data: string) {
	const file = path.join(data, 'footprints.yaml');
	if (!fs.existsSync(file)) return;
	const text = fs.readFileSync(file, 'utf8');
	const records = load(text);
	if (
		text.includes('_fuyaoUuid') ||
		(records && typeof records === 'object' && '_fuyaoTrips' in records)
	) {
		throw new Error('请使用管理端生成的公开旅行和足迹数据');
	}
}

/** Reject raw managed years before a legacy importer can rewrite them. */
export function assertPublicAlbums(root: string) {
	if (!fs.existsSync(root)) return;
	for (const file of fs.readdirSync(root)) {
		if (!/^\d{4}\.json$/.test(file)) continue;
		const year = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
		if (year.photos?.some((p: object) => Object.hasOwn(p, 'publication'))) {
			throw new Error('请先由管理端生成相册发布副本');
		}
	}
}
