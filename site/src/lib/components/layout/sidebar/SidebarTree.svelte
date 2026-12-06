<script lang="ts">
	/**
	 * 递归侧边栏树形组件
	 *
	 * 支持文件夹嵌套、自动展开激活路径，以及隐藏根节点的一级列表。
	 *
	 * @prop item - 树节点数据
	 * @prop depth - 当前嵌套深度（用于计算缩进）
	 * @prop hideRoot - 仅渲染子项，不显示根节点行
	 */
	import { prefersReducedMotion } from 'svelte/motion';
	import Folder from 'lucide-svelte/icons/folder';
	import FolderOpen from 'lucide-svelte/icons/folder-open';
	import SidebarItem from './Item.svelte';
	import SidebarTree from './SidebarTree.svelte';
	import type { SidebarItemType } from '$lib/types/sidebar';
	import { tick, untrack } from 'svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';

	let {
		item,
		depth = 0,
		hideRoot = false,
		treeRoot = true
	} = $props<{
		item: SidebarItemType;
		depth?: number;
		hideRoot?: boolean;
		treeRoot?: boolean;
	}>();

	const hasActiveChild = (node: SidebarItemType): boolean => {
		if (node.isActive) return true;
		if (node.items) return node.items.some((child) => hasActiveChild(child));
		return false;
	};

	let isOpen = $state(untrack(() => item.defaultExpanded || hasActiveChild(item)));

	const branchId = $props.id();
	let branch = $state<HTMLDivElement>();
	let closing = $state(false);
	let closingTop = $state(0);
	let branchAnimation: Animation | undefined;
	let change = 0;

	function cancelReflow(row: HTMLElement) {
		row
			.getAnimations()
			.find((animation) => animation.id === 'sidebar-tree-reflow')
			?.cancel();
	}

	async function toggle(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
		const trigger = event.currentTarget;
		if (typeof trigger.animate !== 'function') {
			isOpen = !isOpen;
			return;
		}

		const revision = ++change;
		const opening = !isOpen;
		const root =
			trigger.closest('[data-sidebar-tree-list]') ?? trigger.closest('[data-sidebar-tree-root]');
		const rows = Array.from(root?.querySelectorAll<HTMLElement>('[data-sidebar-tree-row]') ?? []);
		const reduced = prefersReducedMotion.current;
		const duration = reduced
			? 150
			: event.detail === 0
				? 160
				: matchMedia('(width < 768px)').matches
					? 300
					: 200;
		const previous: { row: HTMLElement; top: number }[] = [];
		for (const row of rows) {
			if (branch?.contains(row) || row.closest('[data-sidebar-tree-closing]')) continue;
			if (!reduced) previous.push({ row, top: row.getBoundingClientRect().top });
			cancelReflow(row);
		}

		const branchStyle = branch ? getComputedStyle(branch) : null;
		const fromTransform = branchStyle?.transform ?? 'translateY(-6px)';
		const fromOpacity = branchStyle?.opacity ?? '0';
		if (!opening) {
			closingTop = trigger.offsetTop + trigger.offsetHeight;
			if (branch?.contains(document.activeElement)) trigger.focus({ preventScroll: true });
		}
		branchAnimation?.cancel();
		closing = !opening;
		isOpen = opening;
		await tick();
		if (change !== revision || !branch?.isConnected) return;

		const moves = previous.map(({ row, top }) => ({
			row,
			offset: row.isConnected ? top - row.getBoundingClientRect().top : 0
		}));
		for (const { row, offset } of moves) {
			if (Math.abs(offset) < 0.5) continue;
			const animation = row.animate(
				[{ transform: `translateY(${offset}px)` }, { transform: 'none' }],
				{ duration, easing: 'ease-in-out' }
			);
			animation.id = 'sidebar-tree-reflow';
		}

		const transform = reduced ? 'none' : 'translateY(-6px)';
		branchAnimation = branch.animate(
			[
				{ opacity: fromOpacity, transform: reduced ? 'none' : fromTransform },
				...(opening && !reduced ? [{ opacity: fromOpacity, offset: 0.5 }] : []),
				{ opacity: opening ? 1 : 0, transform: opening ? 'none' : transform }
			],
			{
				duration: opening ? duration : reduced ? 150 : duration * 0.3,
				easing: 'ease-in-out',
				fill: 'both'
			}
		);
		const animation = branchAnimation;
		void animation.finished.then(
			() => {
				if (change !== revision) return;
				closing = false;
				if (opening) animation.cancel();
			},
			() => {}
		);
	}
</script>

{#if hideRoot && item.items}
	<div class="flex flex-col" data-sidebar-tree-root={treeRoot ? '' : undefined}>
		{#each item.items as child (child.id ?? child.label)}
			<SidebarTree item={child} {depth} treeRoot={false} />
		{/each}
	</div>
{:else if item.items && item.items.length > 0}
	<div
		class="relative flex flex-col select-none"
		data-sidebar-tree-root={treeRoot ? '' : undefined}
	>
		<button
			onclick={toggle}
			aria-expanded={isOpen}
			aria-controls={isOpen || closing ? branchId : undefined}
			data-sidebar-tree-row
			class="sidebar-item-base {item.isActive ? 'sidebar-item-active' : 'sidebar-item-inactive'}"
			style="padding-left: {depth * 12 + 12}px"
			data-id={item.dataId || item.id}
		>
			<span class="flex items-center justify-center">
				{#if item.icon}
					<item.icon class={item.iconClass || 'sidebar-icon'} />
				{:else if isOpen}
					<FolderOpen class="sidebar-icon" />
				{:else}
					<Folder class="sidebar-icon" />
				{/if}
			</span>
			<Crossfade key={item.label} inline class="inline-grid truncate"
				><span>{item.label}</span></Crossfade
			>
		</button>

		{#if isOpen || closing}
			<div
				bind:this={branch}
				id={branchId}
				inert={!isOpen}
				data-sidebar-tree-closing={!isOpen ? '' : undefined}
				style:top={!isOpen ? `${closingTop}px` : undefined}
				class="ml-[15px] flex flex-col gap-0.5 border-l border-border/40 {!isOpen
					? 'z-content pointer-events-none absolute inset-x-0'
					: ''}"
			>
				{#each item.items as child (child.id ?? child.label)}
					<SidebarTree item={child} depth={depth + 1} treeRoot={false} />
				{/each}
			</div>
		{/if}
	</div>
{:else}
	<div data-sidebar-tree-row style="padding-left: {depth * 12}px" data-id={item.dataId || item.id}>
		{#if item.component}
			<SidebarItem
				label={item.label}
				labelEn={item.labelEn}
				labelClass={item.labelClass}
				labelEnClass={item.labelEnClass}
				color={item.color}
				icon={item.icon}
				href={item.href}
				onclick={item.onClick}
				data-blog-card={item.blogArticleKey}
				data-blog-sidebar-card={item.blogArticleKey ? '' : undefined}
				isActive={item.isActive}
				class={item.class}
			>
				<item.component {...item.componentProps} />
			</SidebarItem>
		{:else}
			<SidebarItem
				label={item.label}
				labelEn={item.labelEn}
				labelClass={item.labelClass}
				labelEnClass={item.labelEnClass}
				color={item.color}
				icon={item.icon}
				href={item.href}
				onclick={item.onClick}
				data-blog-card={item.blogArticleKey}
				data-blog-sidebar-card={item.blogArticleKey ? '' : undefined}
				isActive={item.isActive}
				class={item.class}
			/>
		{/if}
	</div>
{/if}
