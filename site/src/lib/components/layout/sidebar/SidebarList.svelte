<script lang="ts">
	/** Page-owned list, modes and active filter shared by the sidebar and drawer. */
	import X from 'lucide-svelte/icons/x';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { t } from '$lib/i18n/store';
	import SegmentedControl from '$lib/components/ui/display/SegmentedControl.svelte';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';

	let { close }: { close?: () => void } = $props();
	const title = $derived($t(sidebarState.listTitle || 'nav.list'));
</script>

{#snippet modes()}
	<SegmentedControl
		items={sidebarState.availableModes.map((m) => ({ id: m.id, label: $t(m.label), icon: m.icon }))}
		activeId={sidebarState.viewMode}
		onSelect={(id) => sidebarState.setViewMode(id)}
		size="sm"
		noShadow
		embedded={!!close}
		class="!p-0"
	/>
{/snippet}

{#if sidebarState.listComponent}
	<div class="sidebar-list min-w-0">
		<div class="mb-2 flex items-center justify-between gap-1">
			<h2
				class={close
					? 'flex items-center gap-1.5 text-lg font-bold'
					: 'sidebar-section-title flex items-center gap-1.5'}
			>
				{#if sidebarState.listTitleIcon}
					{@const TitleIcon = sidebarState.listTitleIcon}
					<TitleIcon class="size-4 shrink-0" aria-hidden="true" />
				{/if}
				<Crossfade key={title} inline class="inline-grid"><span>{title}</span></Crossfade>
			</h2>
			{#if close}
				<button
					type="button"
					class="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-accent/40"
					aria-label={$t('common.close')}
					onclick={close}
				>
					<X size={20} />
				</button>
			{:else if sidebarState.availableModes.length > 1}
				{@render modes()}
			{/if}
		</div>
		{#if close && sidebarState.availableModes.length > 1}
			<div class="mb-3">{@render modes()}</div>
		{/if}
		{#if sidebarState.filterLabel}
			<button
				type="button"
				class="sidebar-item-base sidebar-item-active mb-1"
				aria-label={$t('layout.sidebar.clearFilter') + ' ' + sidebarState.filterLabel}
				onclick={() => sidebarState.closeMobileDrawer(sidebarState.onFilterClear ?? undefined)}
			>
				<X class="sidebar-icon" />
				<span class="truncate">{sidebarState.filterLabel}</span>
			</button>
		{/if}
		<div class="flex flex-col px-1">
			<sidebarState.listComponent {...sidebarState.listProps} activeId={sidebarState.activeId} />
		</div>
	</div>
{/if}
