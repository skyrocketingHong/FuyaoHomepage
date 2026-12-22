<script lang="ts">
	import { registerBlogArticleTransition } from '$lib/components/blog/articleTransition';
	/**
	 * 最新博客文章组件
	 *
	 * 使用首页预载的文章列表，展示最近 3 篇。
	 * 点击可跳转到文章详情页。
	 */
	import { page } from '$app/state';
	import ArrowRight from 'lucide-svelte/icons/arrow-right';
	import SectionHeader from '$lib/components/home/content/common/SectionHeader.svelte';
	import ContentCard from '$lib/components/home/content/common/ContentCard.svelte';
	import { formatDate } from '$lib/utils/datetime/date';
	import Marquee from '$lib/components/ui/display/Marquee.svelte';
	import { locale } from '$lib/i18n/store';

	let posts = $derived(page.data.latestPosts ?? []);
	registerBlogArticleTransition();
</script>

<div class="pt-4">
	<SectionHeader icon="posts" titleKey="home.hero.latest_posts.title" />

	<div class="space-y-3">
		{#each posts as post (post.article)}
			<ContentCard
				tag="a"
				href={post.article}
				data-blog-card={post.article}
				data-blog-card-url={post.article}
				data-blog-article-link=""
				class="group block transition-all duration-300"
				tilt={true}
			>
				<div class="flex h-full items-center gap-4">
					<div class="flex h-full min-w-0 flex-1 flex-col">
						<!-- 上部：标题和描述 -->
						<div>
							<div class="flex items-start justify-between gap-2">
								<h3
									data-blog-title
									class="min-w-0 flex-1 pr-2 text-base font-semibold text-foreground"
								>
									<Marquee text={post.title} class="w-full" />
								</h3>
								<span
									class="shrink-0 pt-0.5 text-xs whitespace-nowrap text-muted-foreground/60 tabular-nums"
								>
									{formatDate(post.date, $locale)}
								</span>
							</div>
							<div class="mt-1 min-h-0 flex-1 overflow-hidden text-sm text-muted-foreground">
								<Marquee
									text={post.description}
									direction="vertical"
									class="h-[36px] w-full"
									fadeSize="10%"
								/>
							</div>
						</div>

						<!-- 底部：标签和箭头 -->
						<div class="mt-auto flex items-end justify-between pt-1">
							<div class="flex flex-wrap gap-1.5 pr-2">
								{#if post.categories?.length > 0}
									{#each post.categories as cat (cat)}
										<span
											class="rounded-full border border-border bg-secondary/20 px-2 py-0.5 text-[10px] whitespace-nowrap text-muted-foreground"
											>{cat}</span
										>
									{/each}
								{/if}
							</div>
							<div
								class="shrink-0 pb-0.5 text-muted-foreground/50 transition-transform group-hover:translate-x-1 group-hover:text-rose-400"
							>
								<ArrowRight size={16} />
							</div>
						</div>
					</div>
				</div>
			</ContentCard>
		{/each}
	</div>
</div>
