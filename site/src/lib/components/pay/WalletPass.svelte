<script module lang="ts">
	/** 已完成二维码处理、可直接交给 Wallet Pass 渲染的支付方式。 */
	export interface WalletPayment {
		/** 不受配置排序影响的稳定卡片 ID。 */
		id: string;
		/** 配置中的显示名称，自定义渠道的默认标题。 */
		name: string;
		nameZh?: string;
		nameEn?: string;
		description?: string;
		descriptionEn?: string;
		/** 已校验的支付应用链接；不可用时为空字符串。 */
		url: string;
		/** 支付方式图标键。 */
		icon: string;
		/** Pass 的不透明品牌色。 */
		brandColor: string;
		/** 根据品牌色亮度计算出的前景色。 */
		foregroundColor: '#000000' | '#ffffff';
		/** 品牌图标底座颜色。 */
		iconSurfaceColor: string;
		/** 支付链接是否可直接打开。 */
		linkAvailable: boolean;
		/** 浏览器本地生成的二维码 Data URL。 */
		qrCodeDataUrl?: string;
		/** 二维码生成是否失败。 */
		qrError?: boolean;
	}
</script>

<script lang="ts">
	/**
	 * 使用统一三段式组件组合的支付方式 Pass。
	 *
	 * 身份条是唯一的卡片选择按钮；内容区承载状态提示和完整二维码；操作区仅渲染
	 * 真实支付链接或不可点击状态。二维码尺寸与紧凑布局由父级卡栈通过 CSS 变量控制，
	 * 本组件不计算卡片坐标、层级、Dock 避让或整体动画。
	 *
	 * @prop payment - 已处理的支付方式与二维码数据。
	 * @prop selected - 当前卡片是否选中。
	 * @prop onselect - 通过身份条选择当前卡片的回调。
	 */
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import PassActionArea from '$lib/components/pay/pass/PassActionArea.svelte';
	import PassCard from '$lib/components/pay/pass/PassCard.svelte';
	import PassContentArea from '$lib/components/pay/pass/PassContentArea.svelte';
	import PassIdentityBar from '$lib/components/pay/pass/PassIdentityBar.svelte';
	import CircleAlert from 'lucide-svelte/icons/circle-alert';
	import ExternalLink from 'lucide-svelte/icons/external-link';
	import Copy from 'lucide-svelte/icons/copy';
	import Download from 'lucide-svelte/icons/download';
	import SiAlipay from '@icons-pack/svelte-simple-icons/icons/SiAlipay';
	import SiWechat from '@icons-pack/svelte-simple-icons/icons/SiWechat';
	import SiQq from '@icons-pack/svelte-simple-icons/icons/SiQq';
	import SiContactlesspayment from '@icons-pack/svelte-simple-icons/icons/SiContactlesspayment';
	import { t, locale } from '$lib/i18n/store';
	import { locales } from '$lib/i18n';
	import { paymentLabel } from '$lib/utils/domain/payments';

	interface Props {
		payment: WalletPayment;
		selected?: boolean;
		onselect?: (event: MouseEvent) => void;
	}

	let { payment, selected = false, onselect }: Props = $props();

	const iconMap: Record<string, typeof SiAlipay> = {
		alipay: SiAlipay,
		wechat: SiWechat,
		qq: SiQq,
		unionpay: SiContactlesspayment
	};

	let IconComponent = $derived(
		Object.hasOwn(iconMap, payment.icon) ? iconMap[payment.icon] : SiContactlesspayment
	);
	let paymentName = $derived.by(() => {
		const icon = Object.hasOwn(iconMap, payment.icon)
			? (payment.icon as keyof (typeof locales)['en-US']['pay']['methods'])
			: 'other';
		return paymentLabel(
			payment,
			$locale === 'en-US',
			locales['zh-CN'].pay.methods[icon],
			locales['en-US'].pay.methods[icon]
		);
	});
	let copyState = $state<'' | 'copied' | 'failed'>('');
	let stateLabel = $derived(
		copyState
			? $t('pay.ticket.' + copyState)
			: ($locale === 'en-US' ? payment.descriptionEn : payment.description) || $t('pay.card.ready')
	);
	function saveQR() {
		if (!payment.qrCodeDataUrl) return;
		const download = document.createElement('a');
		download.href = payment.qrCodeDataUrl;
		download.download = payment.icon + '-qr.png';
		download.click();
	}
	async function copyLink() {
		try {
			await navigator.clipboard.writeText(payment.url);
			copyState = 'copied';
		} catch {
			copyState = 'failed';
		}
	}
	$effect(() => {
		if (!selected) copyState = '';
	});
	let actionLabel = $derived(
		payment.linkAvailable
			? $t('pay.ticket.open_in', { method: paymentName })
			: $t('pay.states.link_unavailable')
	);
	let identityActionLabel = $derived(
		$t(selected ? 'pay.card.collapse' : 'pay.card.expand', { method: paymentName })
	);
	let panelId = $derived(`payment-pass-panel-${payment.id}`);
	let titleId = $derived(`payment-pass-title-${payment.id}`);
</script>

<PassCard
	{selected}
	{panelId}
	labelledBy={titleId}
	cardKey={payment.name}
	surface={payment.brandColor}
	foreground={payment.foregroundColor}
	class="payment-pass"
>
	{#snippet identity()}
		<PassIdentityBar
			iconSurface={payment.iconSurfaceColor}
			{titleId}
			selectable
			{selected}
			controlsId={panelId}
			label={identityActionLabel}
			{onselect}
		>
			{#snippet icon()}
				<IconComponent size={22} />
			{/snippet}
			{#snippet title()}
				<Crossfade key={$locale} inline class="inline-grid max-w-full">
					<span class="truncate">{paymentName}</span>
				</Crossfade>
			{/snippet}
			{#snippet description()}
				<Crossfade key={$locale} inline class="inline-grid max-w-full">
					<span role="status" title={stateLabel} class="truncate">{stateLabel}</span>
				</Crossfade>
			{/snippet}
		</PassIdentityBar>
	{/snippet}

	{#snippet content()}
		<PassContentArea layout="center" class="payment-pass__content">
			{#if payment.qrCodeDataUrl && !payment.qrError}
				<img
					src={payment.qrCodeDataUrl}
					alt={$t('pay.ticket.qr_alt', { method: paymentName })}
					class="payment-pass__qr-zone shrink-0 object-contain"
				/>
			{:else}
				<div
					class="payment-pass__qr-zone content-corners flex shrink-0 flex-col items-center justify-center gap-1 rounded-[12px] bg-white text-center text-neutral-900"
					role="status"
				>
					<CircleAlert class="size-6 shrink-0 text-neutral-500" aria-hidden="true" />
					<strong class="text-xs">{$t('pay.states.qr_error')}</strong>
				</div>
			{/if}
		</PassContentArea>
	{/snippet}

	{#snippet action()}
		<div class="payment-actions">
			{#if payment.linkAvailable}
				<PassActionArea mode="link" href={payment.url} label={actionLabel}>
					<Crossfade key={$locale} inline class="inline-grid min-w-0">
						<span class="truncate">{actionLabel}</span>
					</Crossfade>
					<ExternalLink class="size-4 shrink-0" aria-hidden="true" />
				</PassActionArea>
			{:else}
				<PassActionArea mode="status">
					<Crossfade key={$locale} inline class="inline-grid min-w-0">
						<span class="truncate"
							>{$t(payment.qrError ? 'pay.states.qr_error' : 'pay.ticket.scan')}</span
						>
					</Crossfade>
				</PassActionArea>
			{/if}
			<button
				type="button"
				class="utility"
				aria-label={$t('pay.ticket.copy')}
				title={$t('pay.ticket.copy')}
				onclick={copyLink}><Copy size={17} /></button
			>
			{#if payment.qrCodeDataUrl}
				<button
					type="button"
					class="utility"
					onclick={saveQR}
					aria-label={$t('pay.ticket.save')}
					title={$t('pay.ticket.save')}><Download size={17} /></button
				>
			{/if}
		</div>
	{/snippet}
</PassCard>

<style>
	.payment-actions {
		display: flex;
		align-items: stretch;
	}
	.payment-actions :global(.pass-action) {
		flex: 1;
		min-width: 0;
	}
	.utility {
		display: grid;
		place-items: center;
		min-width: 44px;
		border-top: 1px solid var(--payment-card-divider-color);
		color: inherit;
		cursor: pointer;
		outline-offset: -3px;
	}
	@media (hover: hover) {
		.utility:hover {
			background: color-mix(in srgb, currentColor 8%, transparent);
		}
	}

	.payment-pass__qr-zone {
		box-sizing: border-box;
		width: var(--payment-qr-size);
		height: var(--payment-qr-size);
		color-scheme: light;
	}
</style>
