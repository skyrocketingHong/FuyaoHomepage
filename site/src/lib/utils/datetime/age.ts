/**
 * 年龄计算工具
 *
 * 提供统一的年龄计算逻辑，避免在多个组件中重复计算。
 */

import { publicConfig } from '$lib/config/public';
import { Temporal } from './temporal.ts';

/** 个人出生日期常量 */
export const BIRTH_DATE = publicConfig.profile.birthDate;

/**
 * 计算从出生日期到当前的年龄
 *
 * @param birthDate - 出生日期字符串 (格式: 'YYYY-MM-DD')
 * @returns 按本地自然日计算的周岁
 *
 * @example
 * calculateAge('1999-02-11') // 26 (取决于当前日期)
 */
export function calculateAge(birthDate: string = BIRTH_DATE): number {
	const birthday = Temporal.PlainDate.from(birthDate);
	return birthday.until(Temporal.Now.plainDateISO(), { largestUnit: 'year' }).years;
}
