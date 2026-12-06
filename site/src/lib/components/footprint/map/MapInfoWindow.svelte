<script lang="ts">
	/** 高德默认信息窗内的地点内容及重合地点选择。 */
	import { formatDate } from '$lib/utils/datetime/date';
	import Crossfade from '$lib/components/ui/effect/Crossfade.svelte';
	import type { MarkerConfig } from './types';
	import { locale } from '$lib/i18n/store';
	import { prefersReducedMotion } from 'svelte/motion';
	import { fade } from 'svelte/transition';

	let { places, onSelect } = $props<{
		places: MarkerConfig[];
		onSelect: (place: MarkerConfig) => void;
	}>();
	const place = $derived(places[0]);
	let content: HTMLDivElement;
	let heading = $state<HTMLHeadingElement>();
	let details = $state<HTMLDivElement>();
	let selection:
		| {
				place: MarkerConfig;
				title: HTMLElement;
				left: number;
				top: number;
				fontSize: number;
				duration: number;
		  }
		| undefined;

	function choose(event: MouseEvent & { currentTarget: HTMLButtonElement }, item: MarkerConfig) {
		const title = event.currentTarget.querySelector('span');
		if (title && content && typeof title.animate === 'function') {
			const root = content.getBoundingClientRect();
			const box = title.getBoundingClientRect();
			selection = {
				place: item,
				title,
				left: box.left - root.left,
				top: box.top - root.top,
				fontSize: parseFloat(getComputedStyle(title).fontSize),
				duration: event.detail === 0 ? 180 : matchMedia('(width < 768px)').matches ? 360 : 240
			};
		}
		onSelect(item);
	}

	function isSelection(item: MarkerConfig | undefined) {
		return (
			item &&
			selection &&
			(item === selection.place || (item.id !== undefined && item.id === selection.place.id))
		);
	}

	function exitChoices(node: HTMLElement) {
		if (!selection || places.length !== 1 || !isSelection(place)) return { duration: 0 };
		const width = node.getBoundingClientRect().width;
		const scrollTop = content.scrollTop;
		const clippedBottom = Math.max(0, node.scrollHeight - scrollTop - content.clientHeight);
		node.inert = true;
		node.style.position = 'absolute';
		node.style.left = '0';
		node.style.top = `${-scrollTop}px`;
		node.style.width = `${width}px`;
		node.style.clipPath = `inset(${scrollTop}px 0 ${clippedBottom}px 0)`;
		content.scrollTop = 0;
		if (!prefersReducedMotion.current) {
			selection.title.dataset.mapSharedTitle = '';
			selection.title.style.visibility = 'hidden';
		}
		return fade(node, {
			duration: prefersReducedMotion.current ? 150 : selection.duration * 0.3
		});
	}

	function restoreChoices(node: HTMLElement) {
		if (node.inert) {
			node.inert = false;
			for (const property of ['position', 'left', 'top', 'width', 'clip-path'])
				node.style.removeProperty(property);
			const title = node.querySelector<HTMLElement>('[data-map-shared-title]');
			if (title) {
				delete title.dataset.mapSharedTitle;
				title.style.removeProperty('visibility');
			}
		}
		return { duration: 0 };
	}

	$effect(() => {
		void places;
		if (content) content.scrollTop = 0;
	});

	$effect(() => {
		const target = heading;
		const metadata = details;
		const reduced = prefersReducedMotion.current;
		if (places.length !== 1 || !selection || !isSelection(place)) {
			selection = undefined;
			return;
		}
		if (!target) return;
		const origin = selection;
		selection = undefined;
		if (!target.isConnected) return;
		const root = content.getBoundingClientRect();
		const box = target.getBoundingClientRect();
		const scale = origin.fontSize / parseFloat(getComputedStyle(target).fontSize);
		const x = root.left + origin.left - box.left;
		const y = root.top + origin.top - box.top;
		const viewport = content;
		const needsOverflow =
			!reduced &&
			origin.top + box.height * scale > viewport.clientHeight &&
			(!metadata || metadata.getBoundingClientRect().bottom <= root.bottom + 0.5);
		if (needsOverflow) viewport.style.overflow = 'visible';
		target.focus({ preventScroll: true });
		const move = target.animate(
			reduced
				? [{ opacity: 0 }, { opacity: 1 }]
				: [{ transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transform: 'none' }],
			{ duration: reduced ? 150 : origin.duration, easing: 'cubic-bezier(.32,.72,0,1)' }
		);
		const reveal = metadata?.animate(
			[{ opacity: 0 }, { opacity: 0, offset: reduced ? 0 : 0.5 }, { opacity: 1 }],
			{ duration: reduced ? 150 : origin.duration }
		);
		const clearOverflow = () => {
			if (needsOverflow) viewport.style.removeProperty('overflow');
		};
		void move.finished.then(clearOverflow, () => {});
		return () => {
			clearOverflow();
			move.cancel();
			reveal?.cancel();
		};
	});
</script>

<div
	bind:this={content}
	class="relative max-h-64 w-60 max-w-[calc(100vw-80px)] overflow-y-auto pr-3 text-inherit"
>
	{#if places.length > 1}
		<ul class="flex flex-col gap-2" in:restoreChoices out:exitChoices>
			{#each places as item, index (`${item.id ?? index}`)}
				<li>
					<button
						type="button"
						class="text-left underline"
						onclick={(event) => choose(event, item)}
					>
						<span>{item.title}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else if place}
		<Crossfade key={$locale}>
			<h3
				bind:this={heading}
				tabindex="-1"
				class="relative z-10 origin-top-left text-base font-semibold outline-none"
			>
				{place.title}
			</h3>
			{#if place.visitDate || place.description}
				<div bind:this={details}>
					{#if place.visitDate}
						<p class="mt-1 text-xs opacity-70">{formatDate(place.visitDate, $locale)}</p>
					{/if}
					{#if place.description}
						<p class="mt-2 text-sm leading-relaxed">{place.description}</p>
					{/if}
				</div>
			{/if}
		</Crossfade>
	{/if}
</div>
