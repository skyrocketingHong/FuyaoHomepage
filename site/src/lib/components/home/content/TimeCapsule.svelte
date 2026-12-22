<script lang="ts">
	/**
	 * 时间胶囊组件 (运行时间统计)
	 *
	 * 实时计算并展示网站自 2016-11-20 启动以来的运行时间。
	 * 支持中英文切换，并可通过点击在“大写文字”和“阿拉伯数字”格式间切换。
	 */
	import { onMount, onDestroy } from 'svelte';
	import SectionHeader from '$lib/components/home/content/common/SectionHeader.svelte';
	import ContentCard from '$lib/components/home/content/common/ContentCard.svelte';
	import { t, locale } from '$lib/i18n/store';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import Marquee from '$lib/components/ui/display/Marquee.svelte';
	import { numberToChinese, numberToEnglish } from '$lib/utils/format/number';
	import { seoConfig } from '$lib/config/index';
	import { Temporal } from '$lib/utils/datetime/temporal';

	// 配置
	const siteStart = Temporal.PlainDate.from(seoConfig.startDate).toZonedDateTime('UTC');

	// 状态
	let timeRunning = $state('');
	let maxTime = $state('');
	let useDigits = $state(false); // 是否使用阿拉伯数字格式
	let timer: ReturnType<typeof setInterval>;

	/**
	 * 计算并格式化运行时间
	 */
	function calculateTimeRunning() {
		const elapsed = Temporal.Now.zonedDateTimeISO('UTC').since(siteStart, {
			largestUnit: 'day',
			smallestUnit: 'second'
		});
		const { days, hours, minutes, seconds } = elapsed.sign < 0 ? new Temporal.Duration() : elapsed;

		timeRunning = formatElapsed(days, hours, minutes, seconds);
		// Longest hour and minute/second words keep the same marquee travel distance.
		maxTime = formatElapsed(days, 23, 23, 23);
	}

	function formatElapsed(days: number, hours: number, minutes: number, seconds: number) {
		if (useDigits) {
			// 阿拉伯数字格式
			const d = days.toString().padStart(2, '0');
			const h = hours.toString().padStart(2, '0');
			const m = minutes.toString().padStart(2, '0');
			const s = seconds.toString().padStart(2, '0');

			if ($locale === 'zh-CN') {
				return `${d} 天\n${h} 小时 ${m} 分钟 ${s} 秒`;
			} else {
				return `${d} Day${days === 1 ? '' : 's'}\n${h} Hour${hours === 1 ? '' : 's'} ${m} Minute${minutes === 1 ? '' : 's'} ${s} Second${seconds === 1 ? '' : 's'}`;
			}
		}

		if ($locale === 'zh-CN') {
			// 中文大写格式
			const format = (val: number) => {
				const converted = numberToChinese(val);
				if (val < 10) {
					return '零' + converted;
				} else if (val === 10) {
					return '壹拾';
				}
				return converted;
			};

			return `${format(days)}天\n${format(hours)}小时${format(minutes)}分钟${format(seconds)}秒`;
		} else {
			// 英文单词格式
			const daysText = numberToEnglish(days) + (days === 1 ? ' Day' : ' Days');
			const hoursText = numberToEnglish(hours) + (hours === 1 ? ' Hour' : ' Hours');
			const minsText = numberToEnglish(minutes) + (minutes === 1 ? ' Minute' : ' Minutes');
			const secsText = numberToEnglish(seconds) + (seconds === 1 ? ' Second' : ' Seconds');
			return `${daysText}\n${hoursText}, ${minsText}, ${secsText}`;
		}
	}

	function toggleFormat() {
		useDigits = !useDigits;
		calculateTimeRunning();
	}

	// 响应语言变化
	$effect(() => {
		calculateTimeRunning();
	});

	onMount(() => {
		calculateTimeRunning();
		timer = setInterval(calculateTimeRunning, 1000);
	});

	onDestroy(() => {
		if (timer) clearInterval(timer);
	});
</script>

<div class="pt-4">
	<SectionHeader icon="time" titleKey="home.hero.time_capsule.title" />
	<ContentCard
		class="h-[116px] cursor-pointer"
		tilt={true}
		onclick={toggleFormat}
		role="button"
		tabindex="0"
		onkeydown={(e: { key: string }) => e.key === 'Enter' && toggleFormat()}
	>
		<div class="space-y-2">
			<p class="in:fade text-sm text-muted-foreground">
				<Crossfade key={$locale} inline class="inline-grid"
					><span>{$t('home.hero.time_capsule.subtitle')}</span></Crossfade
				>
			</p>
			<Marquee
				class="h-14 font-mono text-xl font-bold text-orange-400 select-none"
				direction="vertical"
				autoPlay={true}
				fadeSize="1rem"
			>
				<div class="grid w-full grid-cols-[minmax(0,1fr)] whitespace-pre-line tabular-nums">
					<span aria-hidden="true" class="invisible col-start-1 row-start-1 select-none"
						>{maxTime}</span
					>
					<Crossfade key={timeRunning} duration={150} class="col-start-1 row-start-1 self-start">
						<span>{timeRunning}</span>
					</Crossfade>
				</div>
			</Marquee>
		</div>
	</ContentCard>
</div>
