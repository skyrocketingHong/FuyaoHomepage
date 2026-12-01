import type { Config, KitConfig } from '@sveltejs/kit';
import type { BlogPost } from './src/lib/utils/domain/blog.ts';
import adapter from '@sveltejs/adapter-static';
import fs from 'node:fs';
import path from 'node:path';

const contextPath = new URL('./.fuyao/build-context.json', import.meta.url);

function getAssetsDirectory(): string {
	if (!fs.existsSync(contextPath)) return path.resolve('static');
	const context: { assetsDir: string } = JSON.parse(fs.readFileSync(contextPath, 'utf8'));
	return context.assetsDir;
}

export function getPrerenderEntries() {
	const entries = new Set<'*' | `/${string}`>(['*', '/blog/', '/blog/search/']);
	const postsPath = path.join(getAssetsDirectory(), 'posts', 'all.json');

	if (!fs.existsSync(postsPath)) return [...entries];

	const posts: BlogPost[] = JSON.parse(fs.readFileSync(postsPath, 'utf8'));
	for (const post of posts) {
		const categories = post.categories?.length ? post.categories : ['Uncategorized'];
		for (const category of categories) {
			entries.add(`/blog/${category}/`);
			entries.add(`/blog/${category}/${post.slug}/`);
			for (const tag of post.tags ?? []) {
				entries.add(`/blog/${category}/tag/${encodeURIComponent(tag)}/`);
			}
		}
	}

	return [...entries];
}

type PrerenderHttpErrorHandler = Exclude<
	NonNullable<KitConfig['prerender']>['handleHttpError'],
	string | undefined
>;

const externalAssetPrefixes = ['/wp-content/', '/media/albums/', '/images/'];

/** 忽略由 Caddy 提供的持久化资源，其他预渲染错误仍然中止构建。 */
export const handlePrerenderHttpError: PrerenderHttpErrorHandler = ({
	path: requestPath,
	message
}) => {
	if (externalAssetPrefixes.some((prefix) => requestPath.startsWith(prefix))) return;
	throw new Error(message);
};

const config: Config = {
	kit: {
		typescript: {
			config(config) {
				config.include.push(
					'../scripts/**/*.ts',
					'../svelte.config.ts',
					'../eslint.config.ts',
					'../../scripts/**/*.ts',
					'../../tests/**/*.ts'
				);
			}
		},
		files: {
			assets: getAssetsDirectory()
		},
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: '200.html'
		}),
		prerender: {
			entries: getPrerenderEntries(),
			// 站点可以在没有任何文章时完成首次构建：零文章时博客的
			// [...path] 不会被爬取到，属于预期未命中而非配置错误；其余
			// 未命中路由仍然按配置错误抛出。
			handleUnseenRoutes: ({ routes, message }) => {
				const tolerated = routes.every(
					(id) => id === '/blog/(main)/[...path]' || id === '/blog/[...path]'
				);
				if (!tolerated) {
					throw new Error(message);
				}
			},
			handleHttpError: handlePrerenderHttpError
		}
	}
};

export default config;
