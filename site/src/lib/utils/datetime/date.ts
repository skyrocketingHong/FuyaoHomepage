/**
 * 日期处理工具
 *
 * 统一日历日期、近期标记和活动时长的展示。
 */
import type { LocaleKey } from '$lib/i18n';
import { Temporal } from './temporal.ts';

/** 日历日期直接展示，带偏移的时间戳按浏览器的时区展示。 */
function displayDate(value: string | undefined) {
	if (!value) return undefined;
	try {
		if (/[Tt ].*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(value)) {
			return Temporal.Instant.from(value)
				.toZonedDateTimeISO(Temporal.Now.timeZoneId())
				.toPlainDate();
		}
		return Temporal.PlainDate.from(value);
	} catch (error) {
		if (error instanceof RangeError) return undefined;
		throw error;
	}
}

/**
 * 按界面语言格式化日历日期。
 */
export function formatDate(value: string | undefined, locale: LocaleKey = 'zh-CN'): string {
	const date = displayDate(value);
	if (!date) return '';
	if (locale === 'zh-CN') {
		const { year, month, day } = date;
		return `${year}年${String(month).padStart(2, '0')}月${String(day).padStart(2, '0')}日`;
	}
	return date.toLocaleString(locale, { dateStyle: 'long' });
}

/**
 * 检查日期是否在过去 N 天内
 * @param date - 要检查的日期
 * @param days - 被视为"最近"的天数，默认为 7
 */
export function isRecent(value: string | undefined, days = 7): boolean {
	const date = displayDate(value);
	if (!date) return false;
	const elapsedDays = date.until(Temporal.Now.plainDateISO()).days;
	return elapsedDays >= 0 && elapsedDays < days;
}

/** 活动图表的星期标签保留中英文短写。 */
export function formatWeekday(value: string, locale: LocaleKey): string {
	const date = Temporal.PlainDate.from(value);
	return locale === 'zh-CN'
		? date.toLocaleString(locale, { weekday: 'narrow' })
		: date.toLocaleString(locale, { weekday: 'short' }).slice(0, 2);
}

/**
 * 将秒数格式化为时长字符串 (例如 "5h 30m" 或 "5小时30分")
 */
export function formatDuration(seconds: number, locale: LocaleKey = 'zh-CN'): string {
	const isZh = locale === 'zh-CN';
	const wholeSeconds = Math.floor(seconds);
	if (wholeSeconds < 60 || !Number.isSafeInteger(wholeSeconds)) return isZh ? '< 1分' : '< 1m';

	const { hours, minutes } = Temporal.Duration.from({ seconds: wholeSeconds }).round({
		largestUnit: 'hour',
		smallestUnit: 'minute',
		roundingMode: 'trunc'
	});
	if (hours > 0) return isZh ? `${hours}小时${minutes}分` : `${hours}h\u00A0${minutes}m`;
	return isZh ? `${minutes}分` : `${minutes}m`;
}

/** 按日期的年份分组，组内保持原有顺序，年份采用降序。 */
export function groupByYear<T>(
	items: T[],
	getDate: (item: T) => string | undefined,
	unknownYear: string
): [string, T[]][] {
	const getYear = (item: T) => getDate(item)?.slice(0, 4) || unknownYear;
	let groups = Object.groupBy?.(items, getYear);
	if (!groups) {
		const fallback: Record<string, T[]> = Object.create(null);
		for (const item of items) {
			(fallback[getYear(item)] ??= []).push(item);
		}
		groups = fallback;
	}
	// groupBy 的可选键可能缺席，已创建的分组均为数组。
	const entries = Object.entries(groups) as [string, T[]][];
	return entries.sort(([yearA], [yearB]) => yearB.localeCompare(yearA));
}

/**
 * 根据 locale 生成月份标题
 *
 * @param year - 年份
 * @param month - 月份（1-12）
 * @param locale - 语言环境键（zh-CN 或 en-US）
 * @returns 月份标题，如 "2025年03月" 或 "Mar 2025"
 */
export function getMonthLabel(year: number, month: number, locale: LocaleKey = 'zh-CN'): string {
	if (locale === 'zh-CN') return `${year}年${String(month).padStart(2, '0')}月`;
	return Temporal.PlainYearMonth.from({ year, month, calendar: 'gregory' }).toLocaleString(locale, {
		month: 'short',
		year: 'numeric'
	});
}
