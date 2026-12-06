<script lang="ts">
	/**
	 * 个人简介展示组件
	 *
	 * 在 Hero 区域展示个人头像、姓名、职业、年龄及个性签名。
	 * 使用 LiquidGlass、Avatar 和 TextEffect 组件。
	 */
	import Quote from 'lucide-svelte/icons/quote';
	import LiquidGlass from '$lib/components/ui/effect/LiquidGlass.svelte';
	import Avatar from '$lib/components/ui/display/Avatar.svelte';
	import TextEffect from '$lib/components/ui/effect/TextEffect.svelte';
	import { t, locale } from '$lib/i18n/store';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import { calculateAge } from '$lib/utils/datetime/age';
	import { profileConfig } from '$lib/config/index';

	const age = calculateAge();
	const avatarUrl = profileConfig.avatar;
</script>

<!-- 个人信息与描述区域 -->
<LiquidGlass opaque={true} contentCorners class="home-profile" tilt={true}>
	<div class="flex flex-col items-center gap-4 md:flex-row md:gap-8">
		<Avatar
			src={avatarUrl}
			alt="Avatar"
			size="lg"
			showStatus={true}
			statusTitle={$t('home.hero.profile.status')}
		/>

		<div class="flex-1 space-y-4 self-stretch text-center md:self-auto md:text-left">
			<div>
				<Crossfade key={$locale} class="inline-grid">
					<h1 class="text-4xl font-bold whitespace-pre-line text-foreground">
						{$t('home.hero.profile.hello')}{$t('home.hero.profile.im')}<TextEffect
							text={profileConfig.name}
						/>
					</h1>
				</Crossfade>
				<p class="mt-2 text-lg text-muted-foreground">
					<Crossfade key={$locale} inline class="inline-grid"
						><span>{$t('home.hero.profile.age', { age: age.toString() })}</span><span
							>{$t('common.comma')}</span
						><span>{profileConfig.role[$locale === 'zh-CN' ? 'zh' : 'en']}</span></Crossfade
					>
				</p>
			</div>
			<div
				class="home-profile-quote content-corners relative rounded-2xl border border-border bg-secondary/50 p-4"
			>
				<span class="absolute top-2 left-2 h-4 w-4 scale-x-[-1] text-muted-foreground/30">
					<Quote size={16} />
				</span>
				<p class="pl-6 text-muted-foreground italic">
					<Crossfade key={$locale} inline class="inline-grid"
						><span>{profileConfig.quote[$locale === 'zh-CN' ? 'zh' : 'en']}</span></Crossfade
					>
				</p>
			</div>
		</div>
	</div>
</LiquidGlass>

<style>
	:global(.home-profile) {
		--home-profile-radius: var(--radius-2xl);
		--home-profile-inset: calc(var(--spacing) * 3);
		border-radius: var(--home-profile-radius);
		padding: var(--home-profile-inset);
	}

	.home-profile-quote {
		--home-profile-quote-edge-radius: max(
			4px,
			calc(var(--home-profile-radius) - var(--home-profile-inset))
		);
		border-end-start-radius: var(--home-profile-quote-edge-radius);
		border-end-end-radius: var(--home-profile-quote-edge-radius);
	}

	@media (width >= 48rem) {
		/* The avatar sits between the quote and the card's start edge. */
		.home-profile-quote {
			border-end-start-radius: var(--radius-2xl);
		}
	}
</style>
