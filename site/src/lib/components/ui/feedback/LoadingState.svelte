<script lang="ts">
	/**
	 * 加载状态管理器
	 *
	 * 统一管理加载中、错误及正常内容三种状态的切换。
	 * 支持内联 (inline) 和全屏 (fullscreen) 布局模式；全屏模式相对整个视口居中。
	 *
	 * @prop loading - 是否处于加载状态 (默认 false)
	 * @prop error - 错误信息内容 (默认 '')
	 * @prop variant - 布局模式：'inline' | 'fullscreen' (默认 'inline')
	 * @prop text - 自定义加载文案
	 * @prop showText - 是否显示文字 (默认 true)
	 * @prop class - 额外的 CSS 类名
	 * @prop children - Svelte Snippet 正常显示的内容
	 */
	import LoadingSpinner from '$lib/components/ui/feedback/LoadingSpinner.svelte';
	import BottomInfo from '$lib/components/layout/bottom-info/BottomInfo.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { fade } from 'svelte/transition';
	import { t, locale } from '$lib/i18n/store';
	import type { Snippet } from 'svelte';

	interface Props {
		/** 是否处于加载状态 */
		loading?: boolean;
		/** 错误信息 */
		error?: string;
		/** 布局模式：inline (内联) 或 fullscreen (全屏) */
		variant?: 'inline' | 'fullscreen';
		/** 自定义加载文案，默认使用 i18n */
		text?: string;
		/** 是否显示加载文字 */
		showText?: boolean;
		/** 是否显示版权信息 */
		showCopyright?: boolean;
		/** 是否添加侧边栏偏移 */
		sidebarOffset?: boolean;
		/** 额外的 CSS 类名 */
		class?: string;
		/** 子内容 */
		children?: Snippet;
	}

	let {
		loading = false,
		error = '',
		variant = 'inline',
		text = '',
		showText = true,
		showCopyright = true,
		sidebarOffset = false,
		class: className = '',
		children
	}: Props = $props();

	// 获取显示的文案
	const displayText = $derived(text || $t('common.loading'));
</script>

{#if loading}
	{#if variant === 'fullscreen'}
		<!-- 全屏模式 -->
		<div
			data-status-layout="viewport"
			class="relative h-full w-full bg-background {sidebarOffset ? 'md:pl-72' : ''} {className}"
		>
			<div class="viewport-state-region viewport-state-region--fullscreen z-content">
				{#if showText}
					<div
						class="relative min-w-0 text-center"
						class:loading-destination={!!text}
						class:loading-short={!text}
					>
						<LoadingSpinner size="md" class="absolute top-1/2 right-full mr-4 -translate-y-1/2" />
						<span
							class="text-xs font-medium tracking-widest [overflow-wrap:anywhere] text-muted-foreground"
						>
							<Crossfade key={$locale} inline class="w-full">
								{displayText}
							</Crossfade>
						</span>
					</div>
				{:else}
					<LoadingSpinner size="md" />
				{/if}
			</div>

			{#if showText && showCopyright}
				<div
					class="absolute flex w-full justify-center"
					style="bottom: max(16px, env(safe-area-inset-bottom));"
				>
					<BottomInfo direction="vertical" alignment="center" />
				</div>
			{/if}
		</div>
	{:else}
		<!-- 内联模式 -->
		<div class="inline-flex items-center gap-3 text-muted-foreground {className}" in:fade>
			<LoadingSpinner size="sm" />
			{#if showText}
				<Crossfade
					key={$locale}
					class={text ? 'inline-grid items-center' : 'inline-grid min-w-[6em] items-center'}
				>
					<span>{displayText}</span>
				</Crossfade>
			{/if}
		</div>
	{/if}
{:else if error}
	<div
		class="content-corners rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-destructive {className}"
		in:fade
	>
		{error}
	</div>
{:else if children}
	{@render children()}
{/if}

<style>
	.loading-short {
		width: 5rem;
	}
	.loading-destination {
		width: min(17rem, 100% - 5rem);
	}
</style>
