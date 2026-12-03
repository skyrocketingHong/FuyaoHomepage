import type { LocaleKey } from '../../i18n';
import type { Photo } from '../../types/album.ts';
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
