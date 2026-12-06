/** Tracks matching articles across category and tag navigation. */
import { goto, onNavigate } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { tick } from 'svelte';
import type { OnNavigate } from '@sveltejs/kit';
import { getStartViewTransition } from '$lib/utils/effect/appearanceTransition.svelte';

let requested: { from: string; to: string; direction: number; keyboard: boolean } | undefined;
const visited = new Set<string>();
const path = (url: URL) => url.pathname + url.search;

export function navigateBlogFilter(
	to: `/blog/${string}/`,
	options?: Parameters<typeof goto>[1],
	direction = 1,
	keyboard = document.activeElement?.matches(':focus-visible') ?? false
) {
	const request = {
		from: path(page.url),
		to: path(new URL(resolve(to), page.url)),
		direction,
		keyboard
	};
	requested = request;
	return goto(resolve(to), options).finally(() => {
		if (requested === request) requested = undefined;
	});
}

function visibleCards() {
	const list = Array.from(document.querySelectorAll<HTMLElement>('[data-blog-list]')).find(
		(element) => element.getClientRects().length && !element.closest('[inert]')
	);
	const viewport = list?.closest('.main-content')?.getBoundingClientRect();
	return Array.from(list?.querySelectorAll<HTMLElement>('[data-blog-card]') ?? []).filter(
		(card) => {
			const rect = card.getBoundingClientRect();
			return viewport && rect.bottom > viewport.top && rect.top < viewport.bottom;
		}
	);
}

export function registerBlogListTransition() {
	let active: ViewTransition | undefined;
	let cleanup: (() => void) | undefined;

	onNavigate((navigation: OnNavigate) => {
		active?.skipTransition();
		cleanup?.();
		const { from, to } = navigation;
		if (!from || !to || from.url.pathname === to.url.pathname || to.url.hash) return;
		const source = path(from.url);
		const destination = path(to.url);
		const request =
			requested?.from === source && requested.to === destination ? requested : undefined;
		const history =
			navigation.type === 'popstate' && visited.has(source) && visited.has(destination);
		if (!request && !history) return;
		if (!document.querySelector('[data-blog-list]')) return;
		visited.add(source);
		visited.add(destination);

		const root = document.documentElement;
		const start =
			typeof KeyframeEffect !== 'undefined' &&
			'pseudoElement' in KeyframeEffect.prototype &&
			CSS.supports('view-transition-class: blog-list-card')
				? getStartViewTransition()
				: null;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const duration = request?.keyboard ? 180 : matchMedia('(width < 768px)').matches ? 420 : 280;
		const direction =
			request?.direction ?? (navigation.type === 'popstate' && navigation.delta < 0 ? -1 : 1);
		const old = new Map<string, { name: string; rect: DOMRect }>();
		const next = new Map<string, DOMRect>();
		const names = new Set<HTMLElement>();
		root.dataset.blogListMotion = '';
		root.style.setProperty('--blog-list-duration', `${duration}ms`);
		root.style.setProperty('--blog-list-entry', `${direction * 12}px`);

		function clearNames() {
			for (const element of names) {
				element.style.removeProperty('view-transition-name');
				element.style.removeProperty('view-transition-class');
			}
			names.clear();
		}
		function finish() {
			if (cleanup !== finish) return;
			clearNames();
			delete root.dataset.blogListMotion;
			root.style.removeProperty('--blog-list-duration');
			root.style.removeProperty('--blog-list-entry');
			window.removeEventListener('resize', stop);
			preference.removeEventListener('change', stop);
			cleanup = undefined;
			active = undefined;
		}
		const preference = matchMedia('(prefers-reduced-motion: reduce)');
		const stop = () => active?.skipTransition();
		cleanup = finish;
		if (!start) {
			return () => {
				if (reduced) {
					document
						.querySelector('[data-blog-list]')
						?.animate?.([{ opacity: 0 }, { opacity: 1 }], 150);
				}
				finish();
			};
		}

		let serial = 0;
		function nameCards(before: boolean) {
			for (const card of visibleCards()) {
				const key = card.dataset.blogCard;
				if (!key || (before ? old.has(key) : next.has(key))) continue;
				const name = old.get(key)?.name ?? `blog-list-card-${serial++}`;
				const rect = card.getBoundingClientRect();
				if (before) old.set(key, { name, rect });
				else next.set(key, rect);
				card.style.viewTransitionName = name;
				card.style.setProperty('view-transition-class', 'blog-list-card');
				names.add(card);
			}
		}

		nameCards(true);
		return new Promise<void>((resume) => {
			try {
				const transition = start(async () => {
					resume();
					await navigation.complete;
					await tick();
					if (cleanup !== finish) return;
					clearNames();
					nameCards(false);
				});
				active = transition;
				window.addEventListener('resize', stop);
				preference.addEventListener('change', stop);
				void transition.ready.then(
					() => {
						if (active !== transition) return;
						const panel = document.querySelector('.main-content')?.getBoundingClientRect();
						if (!panel) return;
						for (const [key, target] of next) {
							const origin = old.get(key);
							if (
								!origin ||
								Math.abs(origin.rect.top - target.top) < 4 ||
								Math.abs(origin.rect.left - target.left) < 4
							)
								continue;
							const position = (left: number, top: number, x = 1, y = 1) =>
								`translate3d(${left}px,${top}px,0) scale(${x},${y})`;
							try {
								root.animate(
									[
										{
											transform: position(
												origin.rect.left,
												origin.rect.top,
												origin.rect.width / target.width,
												origin.rect.height / target.height
											)
										},
										{ transform: position(panel.right, origin.rect.top), offset: 0.48 },
										{ transform: position(panel.left - target.width, target.top), offset: 0.48 },
										{ transform: position(target.left, target.top) }
									],
									{
										pseudoElement: `::view-transition-group(${origin.name})`,
										duration,
										easing: 'ease-in-out',
										fill: 'both'
									} as KeyframeAnimationOptions
								);
							} catch {
								transition.skipTransition();
								break;
							}
						}
					},
					() => {}
				);
				void transition.finished.then(finish, finish);
			} catch {
				finish();
				resume();
			}
		});
	});
}
