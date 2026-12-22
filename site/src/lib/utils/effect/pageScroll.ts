/** Safari follows document scrolling on phones. Wider layouts keep their own scrollports. */
export function pageScroller(node = document.querySelector<HTMLElement>('.main-content')) {
	return node?.hasAttribute('data-document-scroll') ? document.documentElement : node;
}

export function followPage(node: HTMLElement, overlay = false) {
	const phone = matchMedia('(width < 768px)');
	const shell = overlay ? document.querySelector<HTMLElement>('.background-ui-shell') : null;
	const inner = node.querySelector<HTMLElement>('[data-photo-scroll]') ?? node;
	let saved = 0;
	let documentMode = false;
	// A media query can reflow the old scroller to zero before its change event fires.
	let position = inner.scrollTop;
	function remember() {
		if (documentMode !== phone.matches || node.closest('[data-pinned]')) return;
		position = documentMode ? window.scrollY : inner.scrollTop;
	}
	function update() {
		if (documentMode === phone.matches) return;
		documentMode = phone.matches;
		const top = position;
		if (documentMode && shell) {
			saved = window.scrollY;
			shell.style.top = -saved + 'px';
			shell.setAttribute('data-pinned', '');
		}
		node.toggleAttribute('data-document-scroll', documentMode);
		if (documentMode) {
			inner.scrollTop = 0;
			window.scrollTo({ top, behavior: 'instant' });
		} else {
			unpin();
			inner.scrollTo({ top, behavior: 'instant' });
		}
	}
	function unpin() {
		if (!shell) return;
		shell.removeAttribute('data-pinned');
		shell.style.removeProperty('top');
		window.scrollTo({ top: saved, behavior: 'instant' });
	}
	update();
	window.addEventListener('scroll', remember, { passive: true });
	inner.addEventListener('scroll', remember, { passive: true });
	phone.addEventListener('change', update);
	return {
		destroy() {
			window.removeEventListener('scroll', remember);
			inner.removeEventListener('scroll', remember);
			phone.removeEventListener('change', update);
			if (documentMode) {
				node.removeAttribute('data-document-scroll');
				unpin();
			}
		}
	};
}

// Anchor jumps and restores don't signal reading direction.
export function scrollToSection(element: HTMLElement, options: ScrollIntoViewOptions) {
	window.dispatchEvent(new Event('fuyao-section-jump'));
	element.scrollIntoView({
		...options,
		behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : options.behavior
	});
}

/** Anchor the scrim in the page so Safari keeps drawing content below the toolbar. */
export function placeScrim(node: HTMLElement) {
	node.style.top = -node.getBoundingClientRect().top + 'px';
}
