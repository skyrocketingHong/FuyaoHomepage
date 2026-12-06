import { onNavigate } from '$app/navigation';
import { tick } from 'svelte';
import { backgroundInfoState, getBackgroundInfoSource } from '$lib/stores/backgroundInfo.svelte';
import type { BackgroundInfoSource } from '$lib/stores/backgroundInfo.svelte';
import { getStartViewTransition } from '$lib/utils/effect/appearanceTransition.svelte';

let origin:
	| { trigger: HTMLButtonElement; source: BackgroundInfoSource; keyboard: boolean }
	| undefined;

export function rememberBackgroundDetailTrigger(
	event: MouseEvent & { currentTarget: HTMLButtonElement },
	source: BackgroundInfoSource
) {
	origin = { trigger: event.currentTarget, source, keyboard: event.detail === 0 };
}

function showing(element: HTMLElement | undefined | null): element is HTMLElement {
	if (!element?.isConnected || element.closest('[inert]')) return false;
	const box = element.getBoundingClientRect();
	const viewport = window.visualViewport;
	const left = viewport?.offsetLeft ?? 0;
	const top = viewport?.offsetTop ?? 0;
	const right = left + (viewport?.width ?? window.innerWidth);
	const bottom = top + (viewport?.height ?? window.innerHeight);
	return (
		box.width > 0 &&
		box.height > 0 &&
		box.right > left &&
		box.left < right &&
		box.bottom > top &&
		box.top < bottom
	);
}

function footerTrigger(source: BackgroundInfoSource) {
	return Array.from(
		document.querySelectorAll<HTMLElement>(`[data-background-info-trigger="${source}"]`)
	).find(showing);
}

/** Owns the route handoff between the real footer control and the existing detail card. */
export function registerBackgroundDetailTransition() {
	let active: ViewTransition | undefined;
	let cleanup: (() => void) | undefined;

	onNavigate((navigation) => {
		active?.skipTransition();
		cleanup?.();
		const { from, to } = navigation;
		if (!from || !to || !origin) return;
		const fromSource = getBackgroundInfoSource(from.url.pathname);
		const toSource = getBackgroundInfoSource(to.url.pathname);
		const fromPath = from.url.pathname + from.url.search;
		const toPath = to.url.pathname + to.url.search;
		const opening =
			!fromSource && toSource === origin.source && fromPath === backgroundInfoState.returnUrl;
		const closing =
			!toSource && fromSource === origin.source && toPath === backgroundInfoState.returnUrl;
		if (!opening && !closing) return;

		const { trigger, source, keyboard } = origin;
		const card = () => document.querySelector<HTMLElement>('[data-background-info-card]');
		const footer = () => (showing(trigger) ? trigger : footerTrigger(source));
		const focus = () => {
			const target = opening ? card()?.querySelector<HTMLElement>('h2') : footer();
			target?.focus({ preventScroll: true });
		};
		const fromElement = opening ? footer() : card();
		const root = document.documentElement;
		const preference = matchMedia('(prefers-reduced-motion: reduce)');
		const start = showing(fromElement) ? getStartViewTransition() : null;
		if (!start || !fromElement) {
			if (!preference.matches) root.dataset.backgroundDetailMotion = 'instant';
			return () => {
				delete root.dataset.backgroundDetailMotion;
				focus();
			};
		}

		const names = new Map<HTMLElement, string>();
		const labels = new Map<string, string>();
		function name(element: HTMLElement, key: string) {
			names.set(element, element.style.viewTransitionName);
			element.style.viewTransitionName = key;
		}
		function pair(element: HTMLElement, before: boolean) {
			name(element, 'background-info-card');
			for (const label of element.querySelectorAll<HTMLElement>('[data-background-info-label]')) {
				const key = label.dataset.backgroundInfoLabel;
				const text = label.textContent?.trim();
				if (!key || !text || !showing(label)) continue;
				if (before && !labels.has(key)) labels.set(key, text);
				if (
					labels.get(key) !== text ||
					Array.from(names.keys()).some(
						(node) => node.style.viewTransitionName === `background-info-label-${key}`
					)
				)
					continue;
				name(label, `background-info-label-${key}`);
			}
		}
		function restoreNames() {
			for (const [element, name] of names) element.style.viewTransitionName = name;
			names.clear();
		}
		const stop = () => active?.skipTransition();
		const finish = () => {
			if (cleanup !== finish) return;
			restoreNames();
			delete root.dataset.backgroundDetailMotion;
			root.style.removeProperty('--background-detail-duration');
			window.removeEventListener('resize', stop);
			preference.removeEventListener('change', stop);
			active = undefined;
			cleanup = undefined;
		};
		cleanup = finish;
		root.dataset.backgroundDetailMotion = opening ? 'open' : 'close';
		const inputWasKeyboard = opening
			? keyboard
			: document.activeElement?.matches('[data-background-info-view] :focus-visible');
		root.style.setProperty(
			'--background-detail-duration',
			inputWasKeyboard ? '270ms' : matchMedia('(width < 768px)').matches ? '540ms' : '360ms'
		);
		pair(fromElement, true);

		return new Promise<void>((resume) => {
			try {
				const transition = start(async () => {
					resume();
					await navigation.complete;
					await tick();
					if (cleanup !== finish) return;
					restoreNames();
					const after = opening ? card() : footer();
					focus();
					if (showing(after)) pair(after, false);
					else transition.skipTransition();
				});
				active = transition;
				window.addEventListener('resize', stop);
				preference.addEventListener('change', stop);
				void transition.ready.catch(() => {});
				void transition.finished.then(finish, finish);
			} catch {
				finish();
				resume();
				void navigation.complete.then(tick).then(focus);
			}
		});
	});
}
