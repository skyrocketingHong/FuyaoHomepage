import assert from 'node:assert/strict';
import test from 'node:test';
import { followPage, presentPageDialog } from '#site/src/lib/utils/effect/pageScroll';

function surface() {
	const attributes = new Set<string>();
	const styles = new Map<string, string>();
	return Object.assign(new EventTarget(), {
		style: {
			top: '',
			setProperty: styles.set.bind(styles),
			removeProperty: styles.delete.bind(styles),
			getPropertyValue: (name: string) => styles.get(name)
		},
		scrollTop: 0,
		closest: () => null,
		querySelector: () => null,
		setAttribute: (name: string) => attributes.add(name),
		hasAttribute: (name: string) => attributes.has(name),
		removeAttribute: (name: string) => attributes.delete(name),
		toggleAttribute: (name: string, on: boolean) =>
			on ? attributes.add(name) : attributes.delete(name)
	}) as unknown as HTMLElement;
}

test('手机保留原文档位置，退出灯箱后恢复正文滚动', (t) => {
	const shell = surface();
	const phone = Object.assign(new EventTarget(), { matches: true });
	const viewport = Object.assign(new EventTarget(), {
		scrollY: 480,
		scrollTo({ top }: ScrollToOptions) {
			viewport.scrollY = top ?? 0;
			viewport.dispatchEvent(new Event('scroll'));
		}
	});
	Object.assign(globalThis, {
		window: viewport,
		document: { querySelector: () => shell },
		matchMedia: () => phone
	});
	t.after(() => {
		for (const key of ['window', 'document', 'matchMedia']) Reflect.deleteProperty(globalThis, key);
	});
	const main = surface();
	const page = followPage(main);
	assert.equal(viewport.scrollY, 480);
	assert.ok(main.hasAttribute('data-document-scroll'));
	const viewer = followPage(surface(), true);
	assert.ok(shell.hasAttribute('data-pinned'));
	assert.equal(viewport.scrollY, 0);
	viewport.scrollTo({ top: 125 });
	viewer.destroy();
	assert.equal(viewport.scrollY, 480);
	assert.ok(!shell.hasAttribute('data-pinned'));
	page.destroy();
	assert.ok(!main.hasAttribute('data-document-scroll'));
});

test('遮罩随正文缩短，关闭后释放根样式和滚动监听', (t) => {
	const root = surface();
	const body = { offsetHeight: 2400 };
	const viewport = Object.assign(new EventTarget(), { scrollY: 350 });
	let resize: (() => void) | undefined;
	class Observer {
		constructor(callback: () => void) {
			resize = callback;
		}
		observe(node: HTMLElement) {
			assert.equal(node, body);
		}
		disconnect() {
			resize = undefined;
		}
	}
	Object.assign(globalThis, {
		window: viewport,
		document: { documentElement: root, body, querySelector: () => null },
		ResizeObserver: Observer
	});
	t.after(() => {
		for (const key of ['window', 'document', 'ResizeObserver'])
			Reflect.deleteProperty(globalThis, key);
	});
	const dialog = Object.assign(surface(), { showModal() {}, close() {} }) as HTMLDialogElement;
	const modal = presentPageDialog(dialog, { duration: 250 });
	assert.equal(root.style.getPropertyValue('--scrim-duration'), '250ms');
	assert.equal(dialog.style.getPropertyValue('--page-height'), '2400px');
	body.offsetHeight = 1000;
	resize!();
	assert.equal(dialog.style.getPropertyValue('--page-height'), '1000px');
	viewport.scrollY = -10;
	viewport.dispatchEvent(new Event('scroll'));
	assert.equal(dialog.style.getPropertyValue('--panel-top'), '0px');
	modal.destroy();
	assert.equal(root.style.getPropertyValue('--scrim-duration'), undefined);
	assert.equal(resize, undefined);
	viewport.scrollY = 420;
	viewport.dispatchEvent(new Event('scroll'));
	assert.equal(dialog.style.getPropertyValue('--panel-top'), '0px');
});
