<script lang="ts">
	/**
	 * 博客文章卡片分发组件。
	 *
	 * 提供主报道、次级报道、标准网格和紧凑列表四种 Newsroom 变体。
	 */
	import FeaturedPostCard from './FeaturedPostCard.svelte';
	import GridPostCard from './GridPostCard.svelte';
	import ListPostCard from './ListPostCard.svelte';
	import { resolve } from '$app/paths';
	import { getPostUrl } from '$lib/utils/domain/blog';
	import type { BlogPost } from '$lib/utils/domain/blog';

	let {
		post,
		variant = 'grid',
		categories = [],
		activeCategory,
		onclick
	} = $props<{
		post: BlogPost;
		variant?: 'featured' | 'secondary' | 'grid' | 'list';
		categories?: { slug: string; title: string }[];
		activeCategory: string;
		onclick: (post: BlogPost, event: MouseEvent) => void;
	}>();
	const articleUrl = $derived(
		resolve(getPostUrl({ ...post, category: post.category ?? '' }, activeCategory))
	);
</script>

{#if variant === 'featured'}
	<FeaturedPostCard {post} {categories} {articleUrl} {onclick} />
{:else if variant === 'secondary'}
	<GridPostCard {post} {categories} {articleUrl} size="large" {onclick} />
{:else if variant === 'grid'}
	<GridPostCard {post} {categories} {articleUrl} {onclick} />
{:else if variant === 'list'}
	<ListPostCard {post} {categories} {articleUrl} {onclick} />
{/if}
