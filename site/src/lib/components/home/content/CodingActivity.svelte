<script lang="ts">
	/**
	 * WakaTime 编程统计组件。
	 *
	 * 活动代理返回每日 `languages` 秒数明细时，图表按真实组成绘制堆叠柱；代理仅返回
	 * 每日总时长时，日柱保持中性色，并将独立语言代理的七日分布显示为单独分段条，
	 * 不把七日比例复制到每天。柱体可通过悬停或键盘聚焦查看日期、总时长和明细。
	 */
	import { glassSurface } from '$lib/utils/effect/glassScene';
	import { onMount } from 'svelte';
	import SectionHeader from '$lib/components/home/content/common/SectionHeader.svelte';
	import ContentCard from '$lib/components/home/content/common/ContentCard.svelte';
	import Skeleton from '$lib/components/ui/feedback/Skeleton.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { locale, t } from '$lib/i18n/store';
	import { formatDate, formatDuration, formatWeekday } from '$lib/utils/datetime/date';
	import { publicConfig } from '$lib/config/public';

	import { loadJsonResource } from '$lib/utils/network/jsonResource';
	import {
		normalizeCodingDays,
		normalizeAggregateLanguages,
		languageDisplayOrder,
		type DailyLanguageEntry,
		type CodingDayEntry as DayEntry,
		type AggregateLanguageEntry as LangEntry
	} from '$lib/utils/domain/statistics';

	interface ChartLanguage {
		name: string;
		seconds: number;
		percent: number;
		color: string;
	}

	interface ChartDay {
		date: string;
		totalSeconds: number;
		segments: ChartLanguage[];
	}

	const OTHER_LANGUAGE = 'Other';
	const OTHER_COLOR = '#6b7280';
	const NEUTRAL_BAR_COLOR = 'color-mix(in oklab, var(--muted-foreground) 45%, transparent)';
	const WAKATIME_URL = publicConfig.services.codingActivityProxyUrl;
	const LANGUAGES_URL = publicConfig.services.codingLanguagesProxyUrl;

	const colorMap: Record<string, string> = {
		TypeScript: '#3178c6',
		JavaScript: '#f7df1e',
		Python: '#3776ab',
		Rust: '#dea584',
		Go: '#00add8',
		Java: '#ed8b00',
		Svelte: '#ff3e00',
		HTML: '#e34f26',
		CSS: '#1572b6',
		YAML: '#cb171e',
		Markdown: '#083fa1',
		Bash: '#4eaa25',
		Other: OTHER_COLOR
	};

	let days = $state<DayEntry[]>([]);
	let languages = $state<LangEntry[]>([]);
	let loading = $state(true);
	let errorKey = $state('');
	let activeDayIndex = $state<number | null>(null);

	let totalText = $derived(
		formatDuration(
			days.reduce((sum, day) => sum + getDayTotal(day), 0),
			$locale
		)
	);

	let aggregateLanguageMap = $derived.by(() => {
		return Object.fromEntries(languages.map((language) => [language.name, language] as const));
	});

	let hasDailyLanguageData = $derived(
		days.some((day) => (day.languages ?? []).some((language) => getLanguageSeconds(language) > 0))
	);

	let primaryLanguageNames = $derived.by(() => {
		if (!hasDailyLanguageData) {
			return languages
				.filter((language) => language.name !== OTHER_LANGUAGE && language.percent > 0)
				.sort((a, b) => b.percent - a.percent)
				.slice(0, 3)
				.map((language) => language.name);
		}

		const totals = createDictionary<number>();
		for (const day of days) {
			for (const language of day.languages ?? []) {
				const seconds = getLanguageSeconds(language);
				if (seconds <= 0 || language.name === OTHER_LANGUAGE) continue;
				totals[language.name] = (totals[language.name] ?? 0) + seconds;
			}
		}
		return Object.entries(totals)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 3)
			.map(([name]) => name);
	});

	let chartDays = $derived.by<ChartDay[]>(() => {
		return days.map((day) => {
			const totalSeconds = getDayTotal(day);
			if (!hasDailyLanguageData || totalSeconds <= 0) {
				return { date: day.range.date, totalSeconds, segments: [] };
			}

			const grouped = createDictionary<{ seconds: number; color?: string | null }>();
			for (const language of day.languages ?? []) {
				const seconds = getLanguageSeconds(language);
				if (seconds <= 0) continue;
				const name = primaryLanguageNames.includes(language.name) ? language.name : OTHER_LANGUAGE;
				const current = grouped[name];
				grouped[name] = {
					seconds: (current?.seconds ?? 0) + seconds,
					color: current?.color ?? language.color
				};
			}

			const representedSeconds = Object.values(grouped).reduce(
				(sum, language) => sum + language.seconds,
				0
			);
			if (representedSeconds < totalSeconds) {
				const other = grouped[OTHER_LANGUAGE];
				grouped[OTHER_LANGUAGE] = {
					seconds: (other?.seconds ?? 0) + (totalSeconds - representedSeconds),
					color: other?.color
				};
			}

			const segmentOrder = languageDisplayOrder(primaryLanguageNames);
			const segments = segmentOrder.flatMap((name) => {
				const language = grouped[name];
				if (!language || language.seconds <= 0) return [];
				return [
					{
						name,
						seconds: language.seconds,
						percent: Math.min((language.seconds / totalSeconds) * 100, 100),
						color: resolveLanguageColor(name, language.color, aggregateLanguageMap[name]?.color)
					}
				];
			});

			return { date: day.range.date, totalSeconds, segments };
		});
	});

	let legendLanguages = $derived.by<ChartLanguage[]>(() => {
		if (!hasDailyLanguageData) {
			const topLanguages = languages
				.filter((language) => language.name !== OTHER_LANGUAGE && language.percent > 0)
				.sort((a, b) => b.percent - a.percent)
				.slice(0, 3);
			const topNames = new Set(topLanguages.map((language) => language.name));
			const otherPercent = languages
				.filter((language) => !topNames.has(language.name))
				.reduce((sum, language) => sum + language.percent, 0);
			const result: ChartLanguage[] = topLanguages.map((language) => ({
				name: language.name,
				seconds: 0,
				percent: language.percent,
				color: resolveLanguageColor(language.name, language.color)
			}));
			if (otherPercent > 0) {
				result.push({
					name: OTHER_LANGUAGE,
					seconds: 0,
					percent: otherPercent,
					color: OTHER_COLOR
				});
			}
			return result;
		}

		const totals = createDictionary<number>();
		for (const day of chartDays) {
			for (const segment of day.segments) {
				totals[segment.name] = (totals[segment.name] ?? 0) + segment.seconds;
			}
		}
		const allSeconds = Object.values(totals).reduce((sum, seconds) => sum + seconds, 0);
		return languageDisplayOrder(primaryLanguageNames).flatMap((name) => {
			const seconds = totals[name] ?? 0;
			if (seconds <= 0 || allSeconds <= 0) return [];
			const firstSegment = chartDays
				.flatMap((day) => day.segments)
				.find((segment) => segment.name === name);
			return [
				{
					name,
					seconds,
					percent: (seconds / allSeconds) * 100,
					color: firstSegment?.color ?? resolveLanguageColor(name)
				}
			];
		});
	});

	let activeDay = $derived(activeDayIndex === null ? null : (chartDays[activeDayIndex] ?? null));

	function createDictionary<T>(): Record<string, T> {
		return Object.create(null) as Record<string, T>;
	}

	function getDayTotal(day: DayEntry): number {
		const seconds = Number(day.grand_total?.total_seconds);
		return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
	}

	function getLanguageSeconds(language: DailyLanguageEntry): number {
		const seconds = Number(language.total_seconds ?? language.seconds ?? 0);
		return Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
	}

	function isValidColor(color: string | null | undefined): color is string {
		return typeof color === 'string' && /^#[\da-f]{3}(?:[\da-f]{3})?(?:[\da-f]{2})?$/i.test(color);
	}

	function resolveLanguageColor(
		name: string,
		primary?: string | null,
		secondary?: string | null
	): string {
		if (isValidColor(primary)) return primary;
		if (isValidColor(secondary)) return secondary;
		return colorMap[name] ?? OTHER_COLOR;
	}

	function getLanguageName(name: string): string {
		return name === OTHER_LANGUAGE ? $t('home.hero.coding_activity.other') : name;
	}

	function formatPercent(percent: number): string {
		return new Intl.NumberFormat($locale, { maximumFractionDigits: 1 }).format(percent) + '%';
	}

	function getDayAriaLabel(day: ChartDay): string {
		const summary = [
			formatDate(day.date, $locale),
			$t('home.hero.coding_activity.total'),
			formatDuration(day.totalSeconds, $locale)
		];
		if (day.segments.length > 0) {
			for (const segment of day.segments) {
				summary.push(
					`${getLanguageName(segment.name)} ${formatDuration(segment.seconds, $locale)} ${formatPercent(segment.percent)}`
				);
			}
		} else {
			summary.push($t('home.hero.coding_activity.daily_breakdown_unavailable'));
		}
		return summary.join($t('common.comma'));
	}

	let request: AbortController | null = null;

	async function fetchWakaTime() {
		request?.abort();
		const current = new AbortController();
		request = current;
		loading = true;
		errorKey = '';
		if (!WAKATIME_URL) {
			errorKey = 'home.hero.coding_activity.not_configured';
			loading = false;
			return;
		}

		const isCurrent = () => request === current && !current.signal.aborted;
		if (LANGUAGES_URL) {
			void loadJsonResource<LangEntry[]>(LANGUAGES_URL, {
				signal: current.signal,
				validate: normalizeAggregateLanguages
			})
				.then((value) => {
					if (isCurrent()) languages = value;
				})
				.catch(() => {
					// 语言汇总失败不影响当天总时长或已有每日语言明细。
				});
		}
		try {
			const activity = await loadJsonResource<DayEntry[]>(WAKATIME_URL, {
				signal: current.signal,
				validate: normalizeCodingDays
			});
			if (isCurrent()) {
				days = activity;
				activeDayIndex = null;
			}
		} catch {
			if (isCurrent()) errorKey = 'home.hero.coding_activity.load_error';
		} finally {
			if (isCurrent()) loading = false;
		}
	}

	function maxSeconds(): number {
		return Math.max(...chartDays.map((day) => day.totalSeconds), 1);
	}

	onMount(() => {
		void fetchWakaTime();
		return () => request?.abort();
	});
</script>

<svelte:window
	onpointerdown={(event) => {
		if (!(event.target instanceof Element && event.target.closest('[data-chart-day]')))
			activeDayIndex = null;
	}}
/>

<div class="flex h-full flex-col pt-4">
	<SectionHeader
		icon="coding"
		titleKey="home.hero.coding_activity.title"
		subtitleKey="home.hero.coding_activity.powered_by"
		rightKey="home.hero.coding_activity.past_week"
	/>

	<ContentCard class="h-[116px] shrink-0" tilt={true}>
		{#if loading}
			<div class="flex h-full flex-col justify-between">
				<Skeleton class="h-4 w-24" />
				<div class="flex h-10 items-end gap-1">
					{#each [16, 27, 21, 34, 24, 39, 30] as height, index (index)}
						<Skeleton class="content-corners flex-1 rounded-t" style={`height: ${height}px`} />
					{/each}
				</div>
			</div>
		{:else if errorKey}
			<div class="flex h-full items-center justify-between gap-3">
				<p class="text-sm text-muted-foreground">
					<Crossfade inline key={`${$locale}-${errorKey}`}>{$t(errorKey)}</Crossfade>
				</p>
				{#if WAKATIME_URL}
					<button type="button" class="shrink-0 text-sm underline" onclick={fetchWakaTime}>
						<Crossfade inline key={$locale}>{$t('common.retry')}</Crossfade>
					</button>
				{/if}
			</div>
		{:else}
			<div class="relative flex h-full flex-col justify-between">
				<div class="flex min-h-7 items-start justify-between gap-2 overflow-hidden">
					<span class="shrink-0 text-lg leading-tight font-bold text-foreground">{totalText}</span>
					{#if legendLanguages.length > 0}
						<div
							class="mt-0.5 flex flex-wrap content-start justify-end gap-x-1.5 gap-y-0.5"
							aria-label={$t('home.hero.coding_activity.legend')}
						>
							{#each legendLanguages as language (language.name)}
								<span
									class="inline-flex items-center gap-1 text-[9px] leading-3 whitespace-nowrap text-muted-foreground"
								>
									<span
										class="size-1.5 shrink-0 rounded-full"
										style={`background-color: ${language.color}`}
									></span>
									{getLanguageName(language.name)}
								</span>
							{/each}
						</div>
					{/if}
				</div>

				{#if !hasDailyLanguageData && legendLanguages.length > 0}
					<div
						class="flex h-1.5 w-full shrink-0 overflow-hidden rounded-full bg-muted/50"
						aria-label={$t('home.hero.coding_activity.weekly_distribution')}
					>
						{#each legendLanguages as language (language.name)}
							<span style={`width: ${language.percent}%; background-color: ${language.color}`}
							></span>
						{/each}
					</div>
				{/if}

				<div class="flex h-[58px] shrink-0 items-end gap-1">
					{#each chartDays as day, index (day.date)}
						{@const height =
							day.totalSeconds > 0 ? Math.max((day.totalSeconds / maxSeconds()) * 46, 2) : 2}
						<button
							type="button"
							class="group/bar flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary/60"
							data-chart-day
							aria-label={getDayAriaLabel(day)}
							onpointerenter={(event) => {
								if (event.pointerType === 'mouse') activeDayIndex = index;
							}}
							onclick={(event) => {
								if (
									event.detail &&
									('pointerType' in event
										? event.pointerType !== 'mouse'
										: !matchMedia('(hover: hover)').matches)
								)
									activeDayIndex = activeDayIndex === index ? null : index;
							}}
							onkeydown={(event) => {
								if (event.key === 'Escape') activeDayIndex = null;
							}}
							onpointerleave={(event) => {
								if (event.pointerType === 'mouse') activeDayIndex = null;
							}}
							onfocus={(event) => {
								if (event.currentTarget.matches(':focus-visible')) activeDayIndex = index;
							}}
							onblur={() => (activeDayIndex = null)}
						>
							<div
								class="content-corners flex w-full max-w-7 flex-col-reverse overflow-hidden rounded-t-[3px] opacity-80 transition-opacity duration-200 group-hover/bar:opacity-100 group-focus-visible/bar:opacity-100"
								style={`height: ${height}px; ${day.totalSeconds <= 0 || day.segments.length === 0 ? `background: ${NEUTRAL_BAR_COLOR}` : ''}`}
								aria-hidden="true"
							>
								{#each day.segments as segment (segment.name)}
									<span style={`height: ${segment.percent}%; background-color: ${segment.color}`}
									></span>
								{/each}
							</div>
							<span class="mt-0.5 text-[8px] leading-none text-muted-foreground/70"
								>{formatWeekday(day.date, $locale)}</span
							>
						</button>
					{/each}
				</div>

				{#if activeDay}
					<div
						use:glassSurface={'overlay'}
						role="tooltip"
						class="content-corners pointer-events-none absolute inset-x-0 bottom-[17px] z-20 rounded-lg bg-popover/95 px-2 py-1.5 text-[9px] leading-3 text-popover-foreground shadow-lg backdrop-blur-sm"
					>
						<div class="flex items-center justify-between gap-2 font-semibold">
							<span>{formatDate(activeDay.date, $locale)}</span>
							<span>{formatDuration(activeDay.totalSeconds, $locale)}</span>
						</div>
						{#if activeDay.segments.length > 0}
							<div class="mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
								{#each activeDay.segments as segment (segment.name)}
									<span class="inline-flex items-center gap-1 whitespace-nowrap">
										<span class="size-1.5 rounded-full" style={`background-color: ${segment.color}`}
										></span>
										{getLanguageName(segment.name)}
										{formatDuration(segment.seconds, $locale)}
										{formatPercent(segment.percent)}
									</span>
								{/each}
							</div>
						{:else}
							<p class="mt-0.5 text-muted-foreground">
								{$t('home.hero.coding_activity.daily_breakdown_unavailable')}
							</p>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
	</ContentCard>
</div>
