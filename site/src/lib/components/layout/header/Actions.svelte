<script lang="ts">
	/**
	 * 顶部全局操作区组件
	 *
	 * 按功能分组组织，组间间距 8px：
	 * - 背景模式：桌面端嵌入 chrome 的分段胶囊 Tab，移动端循环按钮 (BackgroundSwitcher)，
	 *   锁定背景页面 (足迹 none / 文章 solid) 通过 backgroundSwitchable 从 DOM 整体卸载
	 * - 主题切换：独立圆形玻璃按钮
	 * - 语言切换：独立紧凑胶囊 (ActionGroup 单按钮)，不再与主题共用边框
	 *
	 * @prop backgroundSwitchable - 是否渲染背景切换器 (默认 true)
	 */
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { glassSurface } from '$lib/utils/effect/glassScene';
	import HeaderActionButton from '$lib/components/layout/header/ActionButton.svelte';
	import ActionGroup from '$lib/components/layout/header/ActionGroup.svelte';
	import BackgroundSwitcher from '$lib/components/layout/header/BackgroundSwitcher.svelte';

	import Moon from 'lucide-svelte/icons/moon';
	import Sun from 'lucide-svelte/icons/sun';
	import Monitor from 'lucide-svelte/icons/monitor';
	import { themeState } from '$lib/stores/app.svelte';
	import { locale, t } from '$lib/i18n/store';

	let { backgroundSwitchable = true } = $props<{ backgroundSwitchable?: boolean }>();

	const hintId = $props.id();
	let tintPanel: HTMLDivElement;
	const tintModes = ['light', 'dark'] as const;
	function openTint(button: HTMLButtonElement) {
		if (!tintPanel.matches(':popover-open')) {
			button.focus({ preventScroll: true });
			tintPanel.showPopover();
			tintPanel
				.querySelectorAll('input')
				[themeState.isDark ? 1 : 0]?.focus({ preventScroll: true });
		}
	}

	function toggleTheme() {
		themeState.cycle();
	}

	function toggleLanguage() {
		locale.toggle();
	}
</script>

<div class="flex shrink-0 items-center gap-2">
	<!-- 背景模式切换 (锁定背景页面不渲染) -->
	{#if backgroundSwitchable}
		<BackgroundSwitcher />
	{/if}

	<!-- 主题切换：独立圆形按钮 -->
	<HeaderActionButton
		onclick={toggleTheme}
		settings={{ open: openTint, hintId }}
		title={$t('layout.header.toggle_theme') + ` (${themeState.preference})`}
		crossfadeKey={themeState.preference}
	>
		{#snippet icon()}
			{#if themeState.preference === 'dark'}
				<Moon size={20} class="shrink-0" />
			{:else if themeState.preference === 'light'}
				<Sun size={20} class="shrink-0" />
			{:else}
				<Monitor size={20} class="shrink-0" />
			{/if}
		{/snippet}
	</HeaderActionButton>

	<span hidden id={hintId}>{$t('layout.header.glass_hint')}</span>
	<div
		bind:this={tintPanel}
		popover="auto"
		role="group"
		aria-label={$t('layout.header.glass_tint')}
		use:glassSurface={'overlay'}
		class="content-corners fixed inset-auto top-[var(--header-height)] right-[var(--content-inline-inset)] m-0 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border-0 bg-popover p-4 text-sm text-popover-foreground"
	>
		<Crossfade key={$locale} class="font-semibold">{$t('layout.header.glass_tint')}</Crossfade>
		{#each tintModes as mode (mode)}
			<label class="mt-3 grid grid-cols-[1fr_auto] items-center gap-1">
				<Crossfade inline key={$locale}>{$t('layout.header.theme.' + mode)}</Crossfade>
				<span class="min-w-[5ch] text-right tabular-nums"
					>{Math.round(themeState.glassTint[mode] * 100)}%</span
				>
				<input
					type="range"
					min="0"
					max="1.5"
					step="0.01"
					class="col-span-2 h-9 w-full accent-current"
					value={themeState.glassTint[mode]}
					aria-valuetext={Math.round(themeState.glassTint[mode] * 100) + '%'}
					oninput={(event) => themeState.setGlassTint(mode, event.currentTarget.valueAsNumber)}
				/>
			</label>
			<button
				type="button"
				class="min-h-9 text-sm underline underline-offset-4"
				aria-label={$t('layout.header.theme.' + mode) + ' ' + $t('layout.header.glass_reset')}
				onclick={() => themeState.setGlassTint(mode)}
				><Crossfade inline key={$locale}>{$t('layout.header.glass_reset')}</Crossfade></button
			>
		{/each}
	</div>

	<!-- 语言切换：独立紧凑胶囊 -->
	<ActionGroup class="h-11 w-11 shrink-0 md:h-9 md:w-9">
		<HeaderActionButton
			bare
			onclick={toggleLanguage}
			title={$t('layout.header.switch_language')}
			crossfadeKey={$locale}
			class="w-11 max-w-11 min-w-11 shrink-0 px-0 md:w-9 md:max-w-9 md:min-w-9"
		>
			{#snippet icon()}
				<div class="relative size-5 shrink-0 basis-5">
					<span
						class="absolute inset-0 flex items-center justify-center text-xs font-bold transition-all duration-300 {$locale ===
						'zh-CN'
							? 'scale-100 opacity-100'
							: 'scale-75 opacity-0'}">ZH</span
					>
					<span
						class="absolute inset-0 flex items-center justify-center text-xs font-bold transition-all duration-300 {$locale ===
						'en-US'
							? 'scale-100 opacity-100'
							: 'scale-75 opacity-0'}">EN</span
					>
				</div>
			{/snippet}
		</HeaderActionButton>
	</ActionGroup>
</div>
