import type { LocaleKey } from '../../i18n';
import type { Trip } from './travel.ts';
import type { Photo, YearGroup } from '../../types/album.ts';
import { Temporal } from '../datetime/temporal.ts';

/** 相册分组与深链接使用 UTC，照片详情沿用浏览器本地时区。 */
export function getAlbumPhotoDate(date: string, timeZone = 'UTC') {
	if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		return Temporal.PlainDate.from(date).toZonedDateTime(timeZone);
	}

	try {
		return Temporal.Instant.from(date).toZonedDateTimeISO(timeZone);
	} catch (err) {
		if (!(err instanceof RangeError)) throw err;
		// 兼容旧索引中无时区的日期时间，沿用本地时间的解释方式。
		return Temporal.PlainDateTime.from(date)
			.toZonedDateTime(Temporal.Now.timeZoneId())
			.withTimeZone(timeZone);
	}
}

/** 返回不带尾部斜杠的照片路径。 */
export function getAlbumPhotoPath(photo: Pick<Photo, 'filename' | 'date'>): `/albums/${string}` {
	const date = getAlbumPhotoDate(photo.date).toPlainDate().toString().replaceAll('-', '/');
	return `/albums/${date}/${photo.filename}`;
}

/** 相册网格和页面标题共用带点分隔的数字格式。 */
export function formatCompactAlbumDateTime(date: string, timeZone?: string): string {
	const time = getAlbumPhotoDate(date, timeZone);
	const calendarDate = time.toPlainDate().toString().replaceAll('-', '.');
	return `${calendarDate} ${time.toPlainTime().toString({ smallestUnit: 'minute' })}`;
}

/** 照片详情的本地日期时间保留现有中英文格式。 */
export function formatAlbumPhotoDateTime(date: string, locale: LocaleKey): string {
	const timeZone = Temporal.Now.timeZoneId();
	const time = getAlbumPhotoDate(date, timeZone);
	if (locale === 'zh-CN') {
		const month = String(time.month).padStart(2, '0');
		const day = String(time.day).padStart(2, '0');
		return `${time.year}年${month}月${day}日 ${time.toPlainTime().toString({ smallestUnit: 'minute' })}`;
	}

	const instant = time.toInstant();
	const calendarDate = instant.toLocaleString(locale, {
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		timeZone
	});
	const clock = instant.toLocaleString(locale, { hour: 'numeric', minute: '2-digit', timeZone });
	return `${calendarDate} ${clock}`;
}

/** Reuse the album's UTC month groups. No extra date parsing or per-device photo arrays. */
export function albumDevices(groups: YearGroup[]) {
	type Bucket = { year: number; month: number; count: number };
	const result = new Map<string, { device: string; count: number; months: Bucket[] }>();
	for (const group of groups) {
		for (const { year, month, photos } of group.months) {
			for (const photo of photos) {
				const device = photo.model || 'Unknown';
				let entry = result.get(device);
				if (!entry) {
					entry = { device, count: 0, months: [] };
					result.set(device, entry);
				}
				entry.count++;
				const previous = entry.months.at(-1);
				if (previous && previous.year === year && previous.month === month) previous.count++;
				else entry.months.push({ year, month, count: 1 });
			}
		}
	}
	return [...result.values()].sort((a, b) => b.count - a.count);
}

/** Only show trips containing a visible photo from the selected album year. */
export function albumTrips(groups: YearGroup[], trips: Trip[]) {
	if (!trips.length) return [];
	const available = new Set<string>();
	for (const group of groups)
		for (const month of group.months)
			for (const photo of month.photos) available.add(getAlbumPhotoPath(photo));
	return trips
		.map(({ id, title, photos }) => ({
			id,
			title,
			paths: photos.map(getAlbumPhotoPath).filter((name) => available.has(name))
		}))
		.filter((trip) => trip.paths.length > 0);
}

export type AlbumTrip = ReturnType<typeof albumTrips>[number];

export function filterAlbum(groups: YearGroup[], device: string, trip?: AlbumTrip) {
	if (!device && !trip) return groups;
	const names = trip && new Set(trip.paths);
	return groups.flatMap((group) => {
		const months = group.months.flatMap((month) => {
			const photos = month.photos.filter(
				(photo) =>
					(!device || (photo.model || 'Unknown') === device) &&
					(!names || names.has(getAlbumPhotoPath(photo)))
			);
			return photos.length ? [{ ...month, photos }] : [];
		});
		return months.length
			? [
					{
						...group,
						months,
						totalPhotos: months.reduce((count, month) => count + month.photos.length, 0)
					}
				]
			: [];
	});
}

/** Adjacent slides warm a preview; only the selected frame needs the original. */
export function albumSlideSource(photo: Photo, selected: boolean, mediaRoot: string) {
	if (!selected && photo.variants?.length) {
		const preview = photo.variants.find((item) => item.width >= 640) ?? photo.variants.at(-1)!;
		return mediaRoot + '/thumbnails/' + preview.path;
	}
	return mediaRoot + '/photos/' + photo.path;
}
