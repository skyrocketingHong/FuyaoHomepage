<script lang="ts">
	/**
	 * 全局加载器组件
	 *
	 * 在初始化或资源加载时显示的全屏遮罩层。
	 *
	 * @prop showContent - 是否显示页面内容 (默认 false)
	 */
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import LoadingState from '$lib/components/ui/feedback/LoadingState.svelte';
	import { t } from '$lib/i18n/store';
	import { publicConfig } from '$lib/config/public';

	let loadingText = $derived(
		`${$t('common.travingto')}${$t('common.colon')}${publicConfig.site.name}`
	);
	let transitionDuration = $derived(prefersReducedMotion.current ? 0 : 400);

	let { showContent } = $props<{ showContent: boolean }>();

	/** 供 SPA fallback 的水合实例触发与正常根布局完全相同的淡出退场。 */
	export function finishLoading(): Promise<void> {
		showContent = true;
		return new Promise((resolve) => window.setTimeout(resolve, transitionDuration));
	}
</script>

<template id="fuyao-global-loader-start"></template>
{#if !showContent}
	<div
		class="viewport-loader z-loader fixed inset-0"
		transition:fade={{ duration: transitionDuration }}
	>
		<LoadingState loading={true} variant="fullscreen" text={loadingText} />
	</div>
{/if}
<template id="fuyao-global-loader-end"></template>
