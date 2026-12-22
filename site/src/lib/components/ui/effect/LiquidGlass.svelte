<script lang="ts">
	/**
	 * 液态玻璃组件
	 *
	 * panel、card、chrome 和 control 共用场景采样与主题材质。纯色页面沿用原有表面。
	 * liveBackdrop 只采集实时 DOM，不使用 SVG。icon 和 opaque 不参与场景适配。
	 * 内容圆角由 CSS 裁切，倾斜和图层提升期间暂时关闭折射。
	 */
	import { cn } from '$lib/utils/index';
	import { glassSurface, requestGlassUpdate } from '$lib/utils/effect/glassScene';
	import { glassCompositor } from '$lib/utils/effect/glassCompositor.svelte';
	import { onMount, untrack } from 'svelte';

	let {
		children,
		class: className,
		tag = 'div',
		variant = 'card',
		tilt = false,
		lazyBlur = false,
		opaque = false,
		staticGlass = false,
		gpuBlur = undefined,
		liveBackdrop = false,
		chromeEdge = 'top',
		showLighting = undefined,
		showGloss = true,
		flat = false,
		refractive = true,
		blur = undefined,
		contentLayout = 'block',
		contentClass = '',
		contentCorners = false,
		...rest
	} = $props();

	// staticGlass 为废弃别名，映射到 panel 变体
	let effectiveVariant = $derived(staticGlass ? 'panel' : variant);

	const VARIANT_BLUR_TOKEN: Record<string, string> = {
		panel: 'var(--glass-panel-blur)',
		card: 'var(--glass-card-blur)',
		chrome: 'var(--glass-chrome-blur)',
		control: 'var(--glass-control-blur)',
		icon: '0px'
	};
	let effectiveBlur = $derived(
		blur !== undefined
			? `${Math.max(0, blur)}px`
			: (VARIANT_BLUR_TOKEN[effectiveVariant] ?? VARIANT_BLUR_TOKEN.card)
	);
	let effectiveShowLighting = $derived(showLighting ?? effectiveVariant === 'control');
	// icon 变体不渲染通用光泽层，高光由 .liquid-glass-icon-tint 的顶部高光单独承担
	let effectiveShowGloss = $derived(showGloss && effectiveVariant !== 'icon');
	const supportsContentCorners =
		typeof CSS !== 'undefined' && CSS.supports('corner-shape', 'superellipse(2)');
	// GPU 合成器绘制普通圆角。连续轮廓由原生 CSS 统一裁切材质、模糊和高光。
	let gpuBlurAllowed = $derived(
		liveBackdrop || effectiveVariant === 'icon' || (contentCorners && supportsContentCorners)
			? false
			: (gpuBlur ?? (effectiveVariant === 'panel' || effectiveVariant === 'card'))
	);

	let el: HTMLElement | undefined = $state();
	let bounds: DOMRect | undefined = undefined;
	let rafId: number;
	let interactionTimer: ReturnType<typeof setTimeout> | undefined;

	let isVisible = $state(false);
	let isInteracting = $state(false);
	let supportsBackdrop = $state(false);
	// prefers-reduced-transparency：关闭高成本模糊，tint 不透明度由 token 媒体查询提高
	let reducedTransparency = $state(false);

	// 状态用于控制是否启用硬件加速层
	// 仅在 可见且交互中 时启用 will-change，平时回退到普通文档流，节省显存
	let shouldPromoteLayer = $derived(isVisible && isInteracting);

	// 是否由共享 GPU 合成器绘制模糊背景 (reduced-transparency 下关闭高成本模糊)
	let useGpuBlur = $derived(
		gpuBlurAllowed && !supportsBackdrop && !opaque && !reducedTransparency && glassCompositor.active
	);

	// 是否应该激活 CSS 毛玻璃效果
	// GPU 合成器接管时不激活；opaque/icon/reduced-transparency 永远不激活；liveBackdrop 由独立分支处理
	// 离屏元素不激活，避免不可见区域持续合成
	// lazyBlur 为 true 时仅在交互时激活 (panel 变体忽略 lazyBlur)
	let shouldApplyBlur = $derived(
		!opaque &&
			!liveBackdrop &&
			!useGpuBlur &&
			!reducedTransparency &&
			effectiveVariant !== 'icon' &&
			isVisible &&
			supportsBackdrop &&
			(effectiveVariant === 'panel' || effectiveVariant === 'chrome' || !lazyBlur || isInteracting)
	);
	// 初始化 IntersectionObserver
	onMount(() => {
		if (!el) return;
		supportsBackdrop =
			CSS.supports('backdrop-filter', 'blur(1px)') ||
			CSS.supports('-webkit-backdrop-filter', 'blur(1px)');

		const observer = new IntersectionObserver(
			(entries) => {
				isVisible = entries[0].isIntersecting;
				if (!isVisible) {
					// 离屏时强制清理状态
					isInteracting = false;
					cancelAnimationFrame(rafId);
				}
			},
			{ threshold: 0 } // 只需进入视口即触发
		);

		observer.observe(el);

		// 监听系统降低透明度偏好：关闭 backdrop-filter 与 GPU 合成，token 侧同步提高 tint 不透明度
		const transparencyQuery = matchMedia(
			'(prefers-reduced-transparency: reduce), (forced-colors: active)'
		);
		reducedTransparency = transparencyQuery.matches;
		const handleTransparencyChange = (e: MediaQueryListEvent) => {
			reducedTransparency = e.matches;
		};
		transparencyQuery.addEventListener('change', handleTransparencyChange);

		return () => {
			observer.disconnect();
			transparencyQuery.removeEventListener('change', handleTransparencyChange);
			cancelAnimationFrame(rafId);
			clearTimeout(interactionTimer);
		};
	});

	// 共享 GPU 合成器注册：panel/card 变体在合成器可用时注册矩形区域，
	// 由合成器统一绘制模糊背景，组件失活或卸载时注销。
	// register/unregister 内部访问的状态必须用 untrack 隔离，
	// 只跟踪 el 与 useGpuBlur，避免形成响应式死循环。
	$effect(() => {
		const target = el;
		const enabled = useGpuBlur;
		if (!target || !enabled) return;
		const regionId = untrack(() => glassCompositor.register(target));
		return () => {
			untrack(() => glassCompositor.unregister(regionId));
		};
	});

	function updateBounds() {
		if (el) bounds = el.getBoundingClientRect();
	}

	function handleMouseEnter() {
		if (!isVisible) return;
		clearTimeout(interactionTimer);
		updateBounds();
		isInteracting = true;
	}

	let lastTime = 0;
	const TARGET_FPS = 60;
	const FRAME_INTERVAL = 1000 / TARGET_FPS;

	function processInput(clientX: number, clientY: number) {
		if (!el || !isVisible) return;

		const currentTime = performance.now();
		if (currentTime - lastTime < FRAME_INTERVAL) return;
		lastTime = currentTime;

		// 确保 bounds 存在
		if (!bounds) updateBounds();

		cancelAnimationFrame(rafId);
		rafId = requestAnimationFrame(() => {
			if (!bounds || !el) return;

			const x = clientX - bounds.left;
			const y = clientY - bounds.top;

			el.style.setProperty('--mouse-x', `${x}px`);
			el.style.setProperty('--mouse-y', `${y}px`);

			if (tilt) {
				const centerX = bounds.width / 2;
				const centerY = bounds.height / 2;
				const rotateX = ((y - centerY) / centerY) * -10;
				const rotateY = ((x - centerX) / centerX) * 10;

				el.style.setProperty('--rotate-x', `${rotateX}deg`);
				el.style.setProperty('--rotate-y', `${rotateY}deg`);
			}
		});
	}

	function handleMouseMove(e: MouseEvent) {
		if (!isInteracting) return;
		processInput(e.clientX, e.clientY);
	}

	function handleTouchStart(e: TouchEvent) {
		if (!isVisible) return;
		clearTimeout(interactionTimer);
		updateBounds();
		isInteracting = true;
		if (e.touches.length > 0) {
			processInput(e.touches[0].clientX, e.touches[0].clientY);
		}
	}

	function handleTouchMove(e: TouchEvent) {
		if (!isVisible) return;
		clearTimeout(interactionTimer);
		isInteracting = true; // 确保移动时也保持交互状态
		if (e.touches.length > 0) {
			processInput(e.touches[0].clientX, e.touches[0].clientY);
		}
	}

	function handleTouchEnd() {
		clearTimeout(interactionTimer);
		// 触摸结束后的延迟清理，防止动画瞬间中断
		interactionTimer = setTimeout(() => {
			handleMouseLeave();
		}, 1000);
	}

	function handleMouseLeave() {
		isInteracting = false;
		if (!el || !tilt) return;

		// 重置旋转
		el.style.setProperty('--rotate-x', `0deg`);
		el.style.setProperty('--rotate-y', `0deg`);

		bounds = undefined;
	}

	// 静止时不保留 perspective 或 translateZ，以免 Chromium 提升图层后显示位移图。
	let transform = $derived(
		shouldPromoteLayer && tilt
			? 'perspective(1000px) rotateX(var(--rotate-x,0deg)) rotateY(var(--rotate-y,0deg)) translateZ(0)'
			: undefined
	);
	$effect(() => {
		void shouldPromoteLayer;
		requestGlassUpdate();
	});
	let baseFilter = $derived(
		shouldApplyBlur ||
			(liveBackdrop && isVisible && supportsBackdrop && !opaque && !reducedTransparency)
			? `blur(${effectiveBlur}) saturate(var(--glass-saturation)) brightness(var(--glass-brightness)) contrast(var(--glass-contrast))`
			: 'none'
	);

	// 表面材质类：
	// liveBackdrop -> 统一基准表面，模糊由最外层原生 backdrop-filter 提供
	// opaque -> 不透明背景 (Card color), 无开销
	// icon -> 无玻璃 tint (主体底色由 .liquid-glass-icon 读取 --section-icon-surface-* token)
	// GPU 合成器或 CSS 模糊激活时 -> 对应变体的 tint 材质 (模糊由合成器/backdrop-filter 提供)
	// 模糊不可用或 reduced-transparency 时 -> 静态磨砂材质作为降级背景 (避免纯白块)
	const VARIANT_SURFACE: Record<string, string> = {
		panel: 'bg-glass-panel',
		chrome: 'bg-glass-chrome',
		control: 'bg-glass-control',
		card: 'bg-glass-card'
	};
	let surfaceClass = $derived(
		liveBackdrop
			? effectiveVariant === 'chrome' && chromeEdge === 'bottom'
				? 'bg-glass-live-bottom'
				: 'bg-glass-live'
			: opaque
				? 'bg-card'
				: effectiveVariant === 'icon'
					? ''
					: shouldApplyBlur || useGpuBlur
						? (VARIANT_SURFACE[effectiveVariant] ?? 'bg-glass-card')
						: 'bg-frosted-static'
	);

	// 内容层：button 内只能包含 phrasing content，使用 span 避免无效嵌套；
	// a 为透明内容模型，继续使用 div
	let contentTag = $derived(tag === 'button' ? 'span' : 'div');
	let contentClasses = $derived(
		cn(
			'relative z-20',
			contentLayout === 'center'
				? 'inline-flex h-full w-full min-w-0 items-center justify-center text-center leading-none'
				: 'block h-full w-full',
			contentClass
		)
	);

	// 可交互标签的焦点与默认样式：
	// 清理浏览器默认按钮外观；键盘聚焦时显示 focus-visible 外环，普通状态无额外外环
	let interactiveClass = $derived(
		tag === 'button'
			? 'cursor-pointer appearance-none border-0 [font:inherit] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary/60'
			: tag === 'a'
				? 'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary/60'
				: ''
	);
</script>

<svelte:element
	this={tag}
	bind:this={el}
	onmouseenter={handleMouseEnter}
	onmousemove={handleMouseMove}
	onmouseleave={handleMouseLeave}
	ontouchstart={handleTouchStart}
	ontouchmove={handleTouchMove}
	ontouchend={handleTouchEnd}
	class={cn(
		'liquid-glass-shell group relative isolate w-full overflow-hidden transition-[transform,box-shadow,background-color] duration-200 ease-out',
		surfaceClass,
		'rounded-2xl p-4',
		contentCorners && 'content-corners',
		interactiveClass,
		effectiveVariant === 'icon' ? 'liquid-glass-icon' : flat ? 'shadow-sm' : 'shadow-lg',
		// 优化：使用 contain 属性隔离布局和绘制，减少页面重排重绘范围
		// liveBackdrop 模式去掉 paint，避免建立错误的 backdrop root 导致实时模糊失效
		liveBackdrop ? '[contain:layout_style]' : '[contain:layout_paint_style]',
		className
	)}
	use:glassSurface={opaque || effectiveVariant === 'icon'
		? 'off'
		: liveBackdrop || !refractive
			? 'live'
			: 'lens'}
	style:transform
	style:will-change={shouldPromoteLayer ? 'transform' : undefined}
	style:--glass-base-filter={baseFilter}
	{...rest}
	data-interacting={isInteracting}
>
	<!-- 装饰层使用 span：tag 允许 button 等行内根元素，div 会造成无效嵌套 -->
	<!-- 透射染色层：与背景滤镜分离，确保静态降级模式也具有材质深度；
	     icon 变体使用该层实现唯一的方向性顶部高光，不参与鼠标跟随 -->
	<span
		class={cn(
			'pointer-events-none absolute inset-0 z-0 rounded-[inherit]',
			effectiveVariant === 'icon' ? 'liquid-glass-icon-tint' : 'liquid-glass-tint'
		)}
	></span>

	<!-- 光照层：仅在交互时显示，且跟随鼠标 -->
	{#if effectiveShowLighting}
		<span
			class={cn(
				'pointer-events-none absolute z-0 h-[250px] w-[250px] transition-opacity duration-300',
				// 当未处在交互状态时，使用 invisible 确保它完全从渲染树中剔除
				isInteracting ? 'visible opacity-100' : 'invisible opacity-0'
			)}
			style={`
				top: 0; left: 0;
				transform: translate(calc(var(--mouse-x, 0px) - 125px), calc(var(--mouse-y, 0px) - 125px));
				background: radial-gradient(circle closest-side, var(--glass-pointer-light), transparent 100%);
				/* 只有在交互时才提升该层的合成，彻底消除静态时的额外 Layer */
				${shouldPromoteLayer ? 'will-change: transform;' : ''}
			`}
		></span>
	{/if}

	<!-- 单层方向性边缘：panel 不绘制四周完整边框 (分隔线由调用方提供)；
	     chrome 仅保留顶部内高光与底部分割线；icon 不渲染边缘层，
	     边界感由 .liquid-glass-icon-tint 的方向性顶部高光单独承担 -->
	{#if effectiveVariant !== 'panel' && effectiveVariant !== 'icon'}
		<span
			class={cn(
				'pointer-events-none absolute inset-0 z-10 rounded-[inherit]',
				effectiveVariant === 'chrome'
					? chromeEdge === 'bottom'
						? 'liquid-glass-edge liquid-glass-edge--chrome-bottom'
						: 'liquid-glass-edge liquid-glass-edge--chrome'
					: 'liquid-glass-edge'
			)}
		></span>
	{/if}

	<!-- 表面光泽 -->
	{#if effectiveShowGloss}
		<span class="liquid-glass-gloss pointer-events-none absolute inset-0 z-10 rounded-[inherit]"
		></span>
	{/if}

	<!-- 内容层 -->
	<svelte:element this={contentTag} class={contentClasses}>
		{@render children()}
	</svelte:element>
</svelte:element>
