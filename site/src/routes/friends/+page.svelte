<script lang="ts">
	/**
	 * 友链页面
	 *
	 * 展示站长个人信息和友链列表，支持按状态分类筛选。
	 */
	import { onMount, tick } from 'svelte';
	import { loadYaml } from '$lib/utils/network/loading';
	import ProfileCard from '$lib/components/friends/ProfileCard.svelte';
	import FriendCard from '$lib/components/friends/FriendCard.svelte';
	import LoadingState from '$lib/components/ui/feedback/LoadingState.svelte';
	import CategoryNav from '$lib/components/layout/nav/CategoryNav.svelte';
	import { t } from '$lib/i18n/store';
	import { headerState } from '$lib/stores/app.svelte';
	import { getStartViewTransition } from '$lib/utils/effect/appearanceTransition.svelte';

	interface Friend {
		name: string;
		url: string;
		description: string;
		avatar: string;
	}

	interface FriendsData {
		online: Friend[];
		offline: Friend[];
	}

	// 分类定义
	const categories = $derived([
		{ slug: 'online', title: $t('common.status.online') },
		{ slug: 'offline', title: $t('common.status.offline') }
	]);

	let friendsData = $state<FriendsData>({ online: [], offline: [] });
	let activeCategory = $state('online');
	let loading = $state(true);
	let error = $state('');
	let list = $state<HTMLDivElement>();
	let transition: ViewTransition | undefined;
	let reducedFade: Animation | undefined;
	let revision = 0;

	// Header ID for cleanup and updates
	let headerId = '';

	// 根据分类获取友链
	let filteredFriends = $derived(
		activeCategory === 'online' ? friendsData.online : friendsData.offline
	);

	function handleCategorySelect(slug: string) {
		const current = ++revision;
		transition?.skipTransition();
		reducedFade?.cancel();
		const root = document.documentElement;
		delete root.dataset.friendsMotion;
		if (activeCategory === slug) return;
		const start = getStartViewTransition();
		if (!start) {
			activeCategory = slug;
			if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
				void tick().then(() => {
					if (revision === current)
						reducedFade = list?.animate?.([{ opacity: 0 }, { opacity: 1 }], 150);
				});
			}
			return;
		}

		root.dataset.friendsMotion = slug;
		const duration = document.activeElement?.matches(':focus-visible')
			? 180
			: matchMedia('(width < 768px)').matches
				? 420
				: 280;
		root.style.setProperty('--friends-motion-duration', `${duration}ms`);
		const finish = () => {
			if (revision !== current) return;
			delete root.dataset.friendsMotion;
			root.style.removeProperty('--friends-motion-duration');
			transition = undefined;
		};
		try {
			const motion = start(async () => {
				if (revision !== current) return;
				activeCategory = slug;
				await tick();
			});
			transition = motion;
			void motion.ready.catch(() => {});
			void motion.finished.then(finish, finish);
		} catch {
			activeCategory = slug;
			finish();
		}
	}

	onMount(() => {
		// 注册到 Header
		headerId = headerState.setMiddle(
			CategoryNav,
			{
				categories,
				activeCategory,
				onSelect: handleCategorySelect
			},
			'friends-nav'
		);

		async function loadData() {
			try {
				friendsData = await loadYaml<FriendsData>('/data/friends.yaml');
			} catch (e) {
				console.error('Failed to load friends list', e);
				error = 'Failed to load friends list';
			} finally {
				loading = false;
			}
		}
		loadData();

		// 清理 Header
		const preference = matchMedia('(prefers-reduced-motion: reduce)');
		const stop = () => transition?.skipTransition();
		window.addEventListener('resize', stop);
		preference.addEventListener('change', stop);
		return () => {
			stop();
			reducedFade?.cancel();
			window.removeEventListener('resize', stop);
			preference.removeEventListener('change', stop);
			if (headerId) headerState.clearMiddle(headerId);
		};
	});

	// 同步 Header 状态
	$effect(() => {
		if (headerId) {
			headerState.updateMiddle(headerId, {
				categories,
				activeCategory,
				onSelect: handleCategorySelect
			});
		}
	});
</script>

<div class="grid grid-cols-[minmax(0,1fr)]">
	<div class="flex flex-col">
		<!-- 个人信息卡片 -->
		{#if activeCategory !== 'offline'}
			<div data-friends-profile><ProfileCard /></div>
		{/if}

		<!-- 友链列表 -->
		<div bind:this={list} data-friends-list class="flex w-full flex-col gap-10">
			<LoadingState {loading} {error} class="w-full justify-center pb-0">
				<div
					data-friends-items={activeCategory}
					class="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-4"
				>
					{#each filteredFriends as friend (friend.url)}
						<FriendCard {friend} isOnline={activeCategory === 'online'} />
					{/each}
				</div>
			</LoadingState>
		</div>
	</div>
</div>

<style>
	:global(:root[data-friends-motion]) {
		view-transition-name: none;
	}

	:global(:root[data-friends-motion]::view-transition) {
		pointer-events: none;
	}

	:global(:root[data-friends-motion]) [data-friends-list] {
		view-transition-name: friends-list;
	}

	:global(:root[data-friends-motion]) [data-friends-profile] {
		view-transition-name: friends-profile;
	}

	:global(:root[data-friends-motion]) [data-friends-items='online'] {
		view-transition-name: friends-online;
	}

	:global(:root[data-friends-motion]) [data-friends-items='offline'] {
		view-transition-name: friends-offline;
	}

	:global(:root[data-friends-motion='offline']) {
		--friends-entry: 10px;
	}

	:global(:root[data-friends-motion='online']) {
		--friends-entry: -10px;
	}

	:global(::view-transition-group(friends-list)),
	:global(::view-transition-group(friends-online)),
	:global(::view-transition-group(friends-offline)),
	:global(::view-transition-group(friends-profile)) {
		animation-duration: var(--friends-motion-duration, 280ms);
		animation-timing-function: ease-in-out;
	}

	:global(::view-transition-old(friends-online)),
	:global(::view-transition-old(friends-offline)),
	:global(::view-transition-old(friends-profile)) {
		animation: friends-exit var(--friends-motion-duration, 280ms) linear both;
	}

	:global(::view-transition-new(friends-online)),
	:global(::view-transition-new(friends-offline)),
	:global(::view-transition-new(friends-profile)) {
		animation: friends-enter var(--friends-motion-duration, 280ms) ease-in-out both;
	}

	@keyframes -global-friends-exit {
		0% {
			opacity: 1;
		}
		30%,
		100% {
			opacity: 0;
		}
	}

	@keyframes -global-friends-enter {
		0%,
		50% {
			opacity: 0;
			translate: var(--friends-entry) 0;
		}
		100% {
			opacity: 1;
			translate: none;
		}
	}
</style>
