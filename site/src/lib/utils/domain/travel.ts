import { getAlbumPhotoPath } from './album.ts';

/** A public trip contains only links resolved by the build that published it. */
export type Trip = {
	id: string;
	title: { zh: string; en: string };
	start: string;
	end: string;
	description?: string;
	places: string[];
	cover?: string;
	photos: {
		filename: string;
		date: string;
		thumbnail?: string;
		isCover?: boolean;
		title?: string;
	}[];
	posts: { title: string; path: string }[];
};

export function filterTrips(
	records: Trip[],
	year: string,
	city: string,
	parent: Map<string, string>,
	place = ''
) {
	return records
		.filter(
			(record) =>
				(!year || (record.start.slice(0, 4) <= year && record.end.slice(0, 4) >= year)) &&
				(!city || record.places.some((id) => id === city || parent.get(id) === city)) &&
				(!place || record.places.includes(place))
		)
		.sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id));
}
export function relatedTrips(records: Trip[], photo?: string, article?: string) {
	return records.filter(
		(record) =>
			record.photos.some((item) => photo && getAlbumPhotoPath(item) === photo) ||
			record.posts.some((item) => item.path === article)
	);
}
