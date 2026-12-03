/** JSON 请求超时、取消及经过验证的成功缓存回归。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import vm from 'node:vm';
import ts from 'typescript';

import { Temporal } from '#site/src/lib/utils/datetime/temporal';
import { readSiteFile } from '#test-fixtures/site';

type LoadJsonResource = typeof import('#site/src/lib/utils/network/jsonResource').loadJsonResource;

function createResource(options: { storageBlocked?: boolean; now?: number } = {}) {
	let now = options.now ?? 10_000;
	let timerId = 0;
	const timers = new Map<number, { callback: () => void; duration: number }>();
	const storage = new Map<string, string>();
	const source = readSiteFile('src/lib/utils/network/jsonResource.ts');
	const context = vm.createContext({
		exports: {},
		AbortController,
		DOMException,
		require: (specifier: string) => {
			assert.equal(specifier, '../datetime/temporal.ts');
			return {
				Temporal: {
					Instant: Temporal.Instant,
					Now: { instant: () => Temporal.Instant.fromEpochMilliseconds(now) }
				}
			};
		},
		fetch,
		localStorage: {
			getItem: (key: string) => {
				if (options.storageBlocked) throw new Error('Storage unavailable');
				return storage.get(key) ?? null;
			},
			setItem: (key: string, value: string) => {
				if (options.storageBlocked) throw new Error('Storage unavailable');
				storage.set(key, value);
			}
		},
		setTimeout: (callback: () => void, duration: number) => {
			timers.set(++timerId, { callback, duration });
			return timerId;
		},
		clearTimeout: (id: number) => timers.delete(id)
	});
	vm.runInContext(
		ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }),
		context
	);
	return {
		load: context.exports.loadJsonResource as LoadJsonResource,
		storage,
		timers,
		advance: (milliseconds: number) => {
			now += milliseconds;
		},
		fireTimeout: () => {
			const entry = timers.entries().next().value;
			assert.ok(entry, 'Expected an active timeout');
			const [id, timer] = entry;
			timers.delete(id);
			now += timer.duration;
			timer.callback();
		}
	};
}

function validateValue(payload: unknown) {
	if (
		!payload ||
		typeof payload !== 'object' ||
		!('value' in payload) ||
		typeof payload.value !== 'string'
	) {
		throw new Error('Invalid response');
	}
	return payload.value.toUpperCase();
}

const RESOURCE_URL = 'https://example.test/data';
const unavailable = async () => {
	throw new TypeError('Network unavailable');
};

test('转换型校验结果缓存原始响应，fresh 缓存命中不再发请求', async () => {
	const resource = createResource();
	let requests = 0;
	const fetchValue: typeof fetch = async () => {
		requests++;
		return Response.json({ value: 'live' });
	};
	assert.equal(
		await resource.load(RESOURCE_URL, { customFetch: fetchValue, validate: validateValue }),
		'LIVE'
	);
	assert.equal(
		await resource.load(RESOURCE_URL, { customFetch: fetchValue, validate: validateValue }),
		'LIVE'
	);
	assert.equal(requests, 1);
	assert.deepEqual(JSON.parse([...resource.storage.values()][0]).data, { value: 'live' });
	assert.equal(resource.timers.size, 0);
});

test('临时 HTTP 错误只重试一次，永久 HTTP 错误不重试', async () => {
	const resource = createResource();
	let requests = 0;
	const transient: typeof fetch = async () =>
		++requests === 1 ? new Response('', { status: 503 }) : Response.json({ value: 'recovered' });
	assert.equal(
		await resource.load(RESOURCE_URL, { customFetch: transient, validate: validateValue }),
		'RECOVERED'
	);
	assert.equal(requests, 2);
	const other = createResource();
	requests = 0;
	await assert.rejects(
		other.load(RESOURCE_URL, {
			customFetch: async () => {
				requests++;
				return new Response('', { status: 404 });
			}
		}),
		/JSON resource unavailable/
	);
	assert.equal(requests, 1);
});

test('响应正文挂起时超时覆盖整个读取过程，两次尝试后结束', async () => {
	const resource = createResource();
	const signals: AbortSignal[] = [];
	const stalled: typeof fetch = async (_url, init) => {
		assert.ok(init?.signal);
		signals.push(init.signal);
		return new Response(new ReadableStream());
	};
	const pending = resource.load(RESOURCE_URL, { customFetch: stalled, timeoutMs: 10 });
	const rejected = assert.rejects(pending, /JSON resource unavailable/);
	await flush();
	assert.equal(signals.length, 1);
	resource.fireTimeout();
	await flush();
	assert.equal(signals.length, 2);
	resource.fireTimeout();
	await rejected;
	assert.ok(signals.every((signal) => signal.aborted));
	assert.equal(resource.timers.size, 0);
});

test('刷新失败可使用仍在有效期内的最后成功结果', async () => {
	const resource = createResource();
	await resource.load(RESOURCE_URL, {
		customFetch: async () => Response.json({ value: 'previous' }),
		validate: validateValue
	});
	resource.advance(20);
	assert.equal(
		await resource.load(RESOURCE_URL, {
			customFetch: unavailable,
			validate: validateValue,
			maxAgeMs: 10,
			staleMaxAgeMs: 100
		}),
		'PREVIOUS'
	);
});

test('超时期间越过 stale 上限时不再回退过期数据', async () => {
	const resource = createResource();
	await resource.load(RESOURCE_URL, {
		customFetch: async () => Response.json({ value: 'previous' }),
		validate: validateValue
	});
	resource.advance(9);
	const pending = resource.load(RESOURCE_URL, {
		customFetch: async () => new Promise(() => {}),
		validate: validateValue,
		maxAgeMs: 1,
		staleMaxAgeMs: 10,
		timeoutMs: 2
	});
	const rejected = assert.rejects(pending, /JSON resource unavailable/);
	resource.fireTimeout();
	await flush();
	resource.fireTimeout();
	await rejected;
});

test('调用方同步中止时不会遗失取消事件、重试或返回 stale 数据', async () => {
	const resource = createResource();
	await resource.load(RESOURCE_URL, {
		customFetch: async () => Response.json({ value: 'previous' }),
		validate: validateValue
	});
	resource.advance(20);
	const caller = new AbortController();
	let requests = 0;
	await assert.rejects(
		resource.load(RESOURCE_URL, {
			customFetch: () => {
				requests++;
				caller.abort();
				return new Promise(() => {});
			},
			validate: validateValue,
			maxAgeMs: 10,
			signal: caller.signal
		}),
		{ name: 'AbortError' }
	);
	assert.equal(requests, 1);
	assert.equal(resource.timers.size, 0);
	await assert.rejects(
		resource.load(RESOURCE_URL, { signal: caller.signal, customFetch: unavailable }),
		{
			name: 'AbortError'
		}
	);
});

test('错误结构不覆盖最后成功缓存，且不会进行无意义的结构错误重试', async () => {
	const resource = createResource();
	await resource.load(RESOURCE_URL, {
		customFetch: async () => Response.json({ value: 'valid' }),
		validate: validateValue
	});
	const before = [...resource.storage.values()];
	resource.advance(20);
	let requests = 0;
	const result = await resource.load(RESOURCE_URL, {
		customFetch: async () => {
			requests++;
			return Response.json({ error: 'bad response' });
		},
		validate: validateValue,
		maxAgeMs: 10
	});
	assert.equal(result, 'VALID');
	assert.equal(requests, 1);
	assert.deepEqual([...resource.storage.values()], before);
});

test('浏览器禁止存储时仍正常返回经校验的网络数据', async () => {
	const resource = createResource({ storageBlocked: true });
	assert.equal(
		await resource.load(RESOURCE_URL, {
			customFetch: async () => Response.json({ value: 'live' }),
			validate: validateValue
		}),
		'LIVE'
	);
	assert.equal(resource.storage.size, 0);
	assert.equal(resource.timers.size, 0);
});

test('服务端数据更新时间延续原有效期，超龄响应不覆盖成功缓存', async () => {
	const now = Temporal.Instant.from('2026-11-10T00:00:00Z').epochMilliseconds;
	const resource = createResource({ now });
	// 公开数据服务使用 Python isoformat()，包含微秒和显式 UTC 偏移。
	const updatedAt = '2026-11-09T01:00:00.123456+00:00';
	assert.equal(
		await resource.load(RESOURCE_URL, {
			customFetch: async () =>
				Response.json(
					{ value: 'last-hour' },
					{
						headers: { 'X-Data-Updated-At': updatedAt }
					}
				),
			validate: validateValue
		}),
		'LAST-HOUR'
	);
	assert.equal(
		JSON.parse([...resource.storage.values()][0]).savedAt,
		now - 23 * 60 * 60 * 1000 + 123
	);
	resource.advance(59 * 60 * 1000);
	assert.equal(
		await resource.load(RESOURCE_URL, {
			customFetch: unavailable,
			validate: validateValue
		}),
		'LAST-HOUR'
	);
	resource.advance(2 * 60 * 1000);
	await assert.rejects(
		resource.load(RESOURCE_URL, {
			customFetch: unavailable,
			validate: validateValue
		}),
		/JSON resource unavailable/
	);

	const expired: typeof fetch = async () =>
		Response.json(
			{ value: 'expired' },
			{
				headers: { 'X-Data-Updated-At': '2026-11-08T23:00:00Z' }
			}
		);
	const other = createResource({ now });
	await assert.rejects(
		other.load(RESOURCE_URL, {
			customFetch: expired,
			validate: validateValue
		}),
		/JSON resource unavailable/
	);
	assert.equal(other.storage.size, 0);
	await other.load(RESOURCE_URL, {
		customFetch: async () => Response.json({ value: 'previous' }),
		validate: validateValue
	});
	const before = [...other.storage.values()];
	other.advance(20);
	assert.equal(
		await other.load(RESOURCE_URL, {
			customFetch: expired,
			validate: validateValue,
			maxAgeMs: 10
		}),
		'PREVIOUS'
	);
	assert.deepEqual([...other.storage.values()], before);

	for (const header of ['invalid timestamp', '2026-11-09T23:00:00', '2026-11-10T01:00:00Z']) {
		const fallback = createResource({ now });
		assert.equal(
			await fallback.load(RESOURCE_URL, {
				customFetch: async () =>
					Response.json(
						{ value: 'live' },
						{
							headers: { 'X-Data-Updated-At': header }
						}
					),
				validate: validateValue
			}),
			'LIVE'
		);
		assert.equal(JSON.parse([...fallback.storage.values()][0]).savedAt, now);
	}
});
