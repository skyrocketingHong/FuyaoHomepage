<script lang="ts">
	/**
	 * 博客文章阅读器返回按钮
	 *
	 * 封装了 HeaderActionButton，提供统一的返回列表操作和视觉反馈。
	 *
	 * @prop onclick - 点击回调
	 */
	import HeaderActionButton from '$lib/components/layout/header/ActionButton.svelte';
	import ChevronLeft from 'lucide-svelte/icons/chevron-left';
	import { t } from '$lib/i18n/store';

	let { onclick, class: className } = $props<{
		onclick: (event: MouseEvent) => void;
		class?: string;
	}>();
</script>

<HeaderActionButton
	{onclick}
	title={$t('blog.back_to_list')}
	crossfadeKey="blog-back-button"
	class={className}
>
	{#snippet text()}
		{$t('blog.back_to_list')}
	{/snippet}
	{#snippet icon()}
		<ChevronLeft size={20} class="shrink-0" />
	{/snippet}
</HeaderActionButton>
