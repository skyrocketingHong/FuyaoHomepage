/** 博客日期兼容当前内容契约及旧 YAML 时间戳。 */
import { Temporal, type TemporalTypes } from './temporal.ts';

const postDatePattern =
	/^(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})(?:(?:[Tt]|[ \t]+)(?<hour>\d{1,2}):(?<minute>\d{2})(?::(?<second>[0-5]\d)(?:\.(?<fraction>\d*))?)?(?:[ \t]*(?:[Zz]|(?<sign>[+-])(?<offsetHour>\d{1,2})(?::?(?<offsetMinute>\d{2}))?))?)?$/;

export function parsePostInstant(value: unknown): TemporalTypes.Instant | undefined {
	if (typeof value !== 'string') return undefined;
	const fields = postDatePattern.exec(value)?.groups;
	if (!fields) return undefined;

	try {
		const date = `${fields.year}-${fields.month.padStart(2, '0')}-${fields.day.padStart(2, '0')}`;
		if (!fields.hour) {
			return Temporal.PlainDate.from(date).toZonedDateTime('UTC').toInstant();
		}
		// 日期和无偏移时间在文章内容契约中使用 UTC。
		const fraction = fields.fraction ? `.${fields.fraction.slice(0, 9)}` : '';
		const time = `${fields.hour.padStart(2, '0')}:${fields.minute}:${fields.second ?? '00'}${fraction}`;
		const offset = fields.sign
			? `${fields.sign}${fields.offsetHour.padStart(2, '0')}:${fields.offsetMinute ?? '00'}`
			: 'Z';
		return Temporal.Instant.from(`${date}T${time}${offset}`);
	} catch {
		return undefined;
	}
}

export function getPostDate(value: unknown): TemporalTypes.PlainDate | undefined {
	return parsePostInstant(value)?.toZonedDateTimeISO('UTC').toPlainDate();
}
