<script lang="ts">
	/**
	 * 足迹页面操作按钮组件
	 *
	 * 提供足迹页面的头部操作入口，包括打开数据生成器模态框的按钮。
	 */
	import Plus from 'lucide-svelte/icons/plus';
	import { t } from '$lib/i18n/store';
	import GeneratorModal from './GeneratorModal.svelte';
	import HeaderActionButton from '$lib/components/layout/header/ActionButton.svelte';

	let showModal = $state(false);
	let trigger = $state<HTMLButtonElement>();
	let anchor = $state<DOMRect | null>(null);
	let duration = $state(390);

	function openModal(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
		trigger = event.currentTarget;
		anchor = trigger.getBoundingClientRect();
		const desktop = matchMedia('(min-width: 48rem)').matches;
		duration = desktop ? (event.detail === 0 ? 220 : 260) : event.detail === 0 ? 350 : 390;
		showModal = true;
	}
</script>

<HeaderActionButton
	onclick={openModal}
	title={$t('footprint.actions.generate_data')}
	crossfadeKey="generate-data"
>
	{#snippet icon()}
		<Plus size={22} strokeWidth={2.2} class="shrink-0" />
	{/snippet}
	{#snippet text()}
		<span class="hidden lg:inline">{$t('footprint.actions.generate_data')}</span>
	{/snippet}
</HeaderActionButton>

{#if showModal}
	<GeneratorModal {anchor} {trigger} {duration} onClose={() => (showModal = false)} />
{/if}
