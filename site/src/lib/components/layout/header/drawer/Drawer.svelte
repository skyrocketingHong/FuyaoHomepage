<script lang="ts">
	/** Modal page list. Native modal isolation keeps the underlying page out of the tab order. */
	import { fade, fly } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import { sidebarState } from '$lib/stores/app.svelte';
	import { t } from '$lib/i18n/store';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import ScrollContainer from '$lib/components/ui/layout/ScrollContainer.svelte';
	import SidebarList from '$lib/components/layout/sidebar/SidebarList.svelte';
	import { handlePanelKeys, panelEase } from '$lib/utils/effect/anchoredPanel';

	function close() {
		sidebarState.closeMobileDrawer();
	}

	function present(dialog: HTMLDialogElement) {
		const trigger = sidebarState.mobileDrawerTrigger;
		dialog.showModal();
		dialog.querySelector<HTMLButtonElement>('.sidebar-list button')?.focus({ preventScroll: true });
		return {
			destroy() {
				dialog.close();
				if (trigger?.isConnected && !trigger.closest('[inert]') && trigger.getClientRects().length)
					trigger.focus({ preventScroll: true });
				if (sidebarState.mobileDrawerTrigger === trigger) sidebarState.mobileDrawerTrigger = null;
			}
		};
	}

	function slide(node: HTMLElement) {
		if (prefersReducedMotion.current) return fade(node, { duration: 150 });
		const rtl = getComputedStyle(node).direction === 'rtl';
		return fly(node, { x: rtl ? '100%' : '-100%', opacity: 1, duration: 350, easing: panelEase });
	}
</script>

{#if sidebarState.isMobileDrawerOpen}
	<dialog
		use:present
		aria-modal="true"
		aria-label={$t(sidebarState.listTitle || 'nav.list')}
		class="sidebar-dialog fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-transparent p-0 text-foreground"
		oncancel={(event) => {
			event.preventDefault();
			close();
		}}
		onkeydown={(event) => handlePanelKeys(event, close)}
	>
		<button
			class="absolute inset-0 touch-none bg-background/60 backdrop-blur-sm"
			type="button"
			tabindex="-1"
			aria-label={$t('common.close')}
			onclick={close}
			transition:fade={{ duration: prefersReducedMotion.current ? 150 : 250 }}
		></button>
		<div class="drawer-panel relative h-full w-[84%] max-w-[360px]" transition:slide>
			<LiquidGlass
				variant="panel"
				flat
				gpuBlur={false}
				class="h-full overflow-hidden rounded-none border-e border-border/40 p-0 shadow-none!"
				contentLayout="fill"
			>
				<ScrollContainer class="drawer-scroll h-full overflow-y-auto overscroll-contain">
					<SidebarList {close} />
				</ScrollContainer>
			</LiquidGlass>
		</div>
	</dialog>
{/if}

<style>
	.sidebar-dialog::backdrop {
		background: transparent;
	}
	:global(html:has(.sidebar-dialog[open])) {
		overflow: hidden;
	}
	:global(html:has(.sidebar-dialog[open]) .mobile-dock) {
		visibility: hidden;
	}
	.drawer-panel :global(.drawer-scroll) {
		padding: calc(8px + env(safe-area-inset-top)) calc(12px + var(--safe-inline))
			calc(16px + env(safe-area-inset-bottom));
	}
	.drawer-panel :global(button) {
		min-height: 44px;
	}
</style>
