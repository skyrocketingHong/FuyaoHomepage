<script lang="ts">
	import { fade } from 'svelte/transition';
	import { cn } from '$lib/utils/index';
	import { tick, type Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { easeControlWidth } from '$lib/utils/effect/controlWidth';

	/**
	 * 交叉淡入淡出组件
	 *
	 * 使用 CSS Grid 或 absolute 定位将退出和进入的组件堆叠在一起，实现平滑的淡入淡出切换。
	 *
	 * @prop key - 触发过渡的唯一标识 (通常是路径或派生状态)
	 * @prop children - Svelte Snippet 内容
	 * @prop duration - 过渡持续时间 (毫秒，默认 300)
	 * @prop inDuration - 进入过渡持续时间 (覆盖 duration)
	 * @prop outDuration - 退出过渡持续时间 (覆盖 duration)
	 * @prop skip - 可选的快照接管信号，跳过本次淡化
	 * @prop class - 额外的 CSS 类名
	 * @prop animateWidth - 行内控件按新标签的实际宽度过渡，退出层不参与测量
	 * @prop scrollable - 是否支持子内容滚动 (默认 false)
	 * @prop inline - 行内模式 (默认 false)。为 true 时使用 span 输出，
	 *   用于 p、标题、按钮、文字链接等行内上下文，避免 div 嵌套导致无效 HTML 与水合不一致
	 */
	let {
		key,
		children,
		duration = 300,
		inDuration,
		outDuration,
		skip,
		class: className = '',
		scrollable = false,
		animateWidth = false,
		inline = false
	}: {
		key: unknown;
		children: Snippet;
		duration?: number;
		inDuration?: number;
		outDuration?: number;
		skip?: () => boolean;
		class?: string;
		scrollable?: boolean;
		animateWidth?: boolean;
		inline?: boolean;
	} = $props();

	let label = $state<HTMLSpanElement>();
	$effect.pre(() => {
		if (!animateWidth) return;
		void key;
		const node = label;
		if (!node) return;
		const width = node.getBoundingClientRect().width;
		let cancelled = false;
		void tick().then(() => {
			if (!cancelled) easeControlWidth(node, width);
		});
		return () => {
			cancelled = true;
		};
	});

	let resolvedInDuration = $derived(prefersReducedMotion.current ? 0 : (inDuration ?? duration));
	let resolvedOutDuration = $derived(prefersReducedMotion.current ? 0 : (outDuration ?? duration));
</script>

{#if scrollable}
	<div class={cn('relative min-h-0', className)}>
		{#key key}
			<div
				class="absolute inset-0"
				in:fade={{ duration: skip?.() ? 0 : resolvedInDuration }}
				out:fade={{ duration: skip?.() ? 0 : resolvedOutDuration }}
			>
				{@render children()}
			</div>
		{/key}
	</div>
{:else if inline}
	<span
		bind:this={label}
		class={cn(
			'inline-grid grid-cols-[minmax(0,1fr)]',
			animateWidth && 'relative min-w-0 overflow-hidden [&>span[inert]]:absolute',
			className
		)}
	>
		{#key key}
			<span
				class="col-start-1 row-start-1"
				in:fade={{ duration: skip?.() ? 0 : resolvedInDuration }}
				out:fade={{ duration: skip?.() ? 0 : resolvedOutDuration }}
			>
				{@render children()}
			</span>
		{/key}
	</span>
{:else}
	<div class={cn('grid grid-cols-[minmax(0,1fr)]', className)}>
		{#key key}
			<div
				class="col-start-1 row-start-1 size-full"
				in:fade={{ duration: skip?.() ? 0 : resolvedInDuration }}
				out:fade={{ duration: skip?.() ? 0 : resolvedOutDuration }}
			>
				{@render children()}
			</div>
		{/key}
	</div>
{/if}
