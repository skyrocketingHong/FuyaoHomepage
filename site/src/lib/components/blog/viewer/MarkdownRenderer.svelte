<script lang="ts">
	/**
	 * Markdown 内容渲染组件
	 *
	 * 高度精简后的渲染器，仅作为渲染调度层。
	 * 解析逻辑托管于 $lib/utils/domain/markdown，
	 * 样式系统托管于 ./reader.css。
	 *
	 * @prop source - 原始 Markdown 字符串
	 * @prop toc - 绑定属性，用于输出解析得到的目录结构
	 */
	import { t } from '$lib/i18n/store';
	import { renderMarkdown } from '$lib/utils/domain/markdown';
	import { linkEnhancer } from '$lib/actions/linkEnhancer.svelte';
	import { tableScrollEnhancer } from '$lib/actions/tableScrollEnhancer.svelte';
	import { mount, unmount, untrack } from 'svelte';
	import LoadingSpinner from '$lib/components/ui/feedback/LoadingSpinner.svelte';
	import { easeControlWidth } from '$lib/utils/effect/controlWidth';
	import 'katex/dist/katex.min.css';
	import '$lib/styles/reader.css';

	let {
		source,
		toc = $bindable([]),
		initialHtml = '',
		initialToc = []
	}: {
		source: string;
		toc?: { id: string; text: string; depth: number }[];
		initialHtml?: string;
		initialToc?: { id: string; text: string; depth: number }[];
	} = $props();

	const initialTocValue = untrack(() => initialToc);
	if (initialTocValue.length > 0 && toc.length === 0) toc = initialTocValue;
	let rootElement = $state<HTMLElement>();

	function articleImages(node: HTMLElement) {
		function ready(image: HTMLImageElement) {
			if (!image.naturalWidth || !image.naturalHeight) return;
			if (!image.matches('[width][height]')) {
				const width = Number(image.getAttribute('width')) || image.naturalWidth;
				image.style.width = width + 'px';
				image.style.aspectRatio = String(image.naturalWidth / image.naturalHeight);
			}
			image.dataset.ready = '';
		}
		function loaded(event: Event) {
			if (event.target instanceof HTMLImageElement) ready(event.target);
		}
		node.addEventListener('load', loaded, true);
		node.querySelectorAll('img').forEach(ready);
		return { destroy: () => node.removeEventListener('load', loaded, true) };
	}

	// 处理 Markdown 渲染
	async function handleRender(src: string) {
		if (!src) return '';

		const result = await renderMarkdown(src, {
			copyLabel: $t('common.copy'),
			tableScrollLabel: $t('blog.scrollable_table')
		});
		toc = result.toc;
		return result.html;
	}

	// 响应式渲染 Promise
	let renderPromise = $derived(handleRender(source));

	// 代码复制逻辑 (保留在 UI 层处理交互反馈)
	const resets = new WeakMap<HTMLButtonElement, ReturnType<typeof setTimeout>>();

	function showLabel(button: HTMLButtonElement, copied: boolean, from?: number) {
		const text = copied ? $t('common.copied') + '!' : $t('common.copy');
		button.setAttribute('aria-label', text);
		if (button.getAttribute('aria-busy') === 'true' || button.textContent === text) return;
		const before = from ?? button.getBoundingClientRect().width;
		const previous = button.firstElementChild ?? document.createElement('span');
		if (!button.firstElementChild) previous.textContent = button.textContent;
		const label = document.createElement('span');
		label.textContent = text;
		button.replaceChildren(label);
		button.classList.toggle('copied', copied);
		easeControlWidth(button, before);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		label.animate([{ opacity: 0 }, { opacity: 1 }], 160);
		if (previous.textContent) {
			previous.setAttribute('aria-hidden', 'true');
			previous.className = 'absolute';
			button.append(previous);
			const fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], 160);
			fade.onfinish = () => previous.remove();
		}
	}

	async function handleCopy(event: MouseEvent) {
		const button = (event.target as Element).closest<HTMLButtonElement>('button.copy-btn');
		if (!button?.dataset.code || button.getAttribute('aria-busy') === 'true') return;
		clearTimeout(resets.get(button));
		const box = button.getBoundingClientRect();
		button.getAnimations().forEach((animation) => animation.cancel());
		button.style.width = box.width + 'px';
		button.style.height = box.height + 'px';
		button.setAttribute('aria-busy', 'true');
		button.replaceChildren();
		const spinner = mount(LoadingSpinner, { target: button, props: { size: 'sm' } });
		let copied = false;
		try {
			await navigator.clipboard.writeText(decodeURIComponent(button.dataset.code));
			copied = true;
		} catch (err) {
			console.error('Failed to copy:', err);
		} finally {
			await unmount(spinner);
			button.removeAttribute('aria-busy');
			button.style.removeProperty('width');
			button.style.removeProperty('height');
		}
		if (!button.isConnected) return;
		showLabel(button, copied, box.width);
		if (copied)
			resets.set(
				button,
				setTimeout(() => {
					if (button.isConnected) showLabel(button, false);
				}, 2000)
			);
	}

	// 服务端预渲染无法获知客户端语言偏好，注水后同步按钮文案和无障碍标签。
	$effect(() => {
		rootElement?.querySelectorAll<HTMLButtonElement>('.copy-btn').forEach((button) => {
			showLabel(button, button.classList.contains('copied'));
		});
		const tableScrollLabel = $t('blog.scrollable_table');
		rootElement?.querySelectorAll<HTMLElement>('.table-container').forEach((container) => {
			container.setAttribute('aria-label', tableScrollLabel);
		});
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={rootElement}
	class="markdown-body"
	use:articleImages
	use:linkEnhancer={{ source }}
	use:tableScrollEnhancer={{ label: $t('blog.scrollable_table') }}
	onclick={handleCopy}
	role="article"
>
	{#if initialHtml}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html initialHtml}
	{:else}
		{#await renderPromise}
			<!-- 骨架屏占位 -->
			<div class="content-corners h-32 animate-pulse rounded bg-secondary/10"></div>
		{:then html}
			{@html html}
		{:catch error}
			<p class="text-red-400">{$t('blog.render_error', { message: error.message })}</p>
		{/await}
	{/if}
</div>
