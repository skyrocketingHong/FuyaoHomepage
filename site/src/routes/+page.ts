import { getPostUrl, type BlogPost } from '$lib/utils/domain/blog';
import { loadJson } from '$lib/utils/network/loading';
import type { PageLoad } from './$types';

/** Resolve the actual row count before the first render, including empty sites. */
export const load = (async ({ fetch }) => {
	const posts = await loadJson<BlogPost[]>('/posts/all.json', { customFetch: fetch }).catch(
		() => []
	);
	const latestPosts = Array.isArray(posts) ? posts.slice(0, 3) : [];
	return {
		latestPosts: latestPosts.map((post) => ({
			...post,
			article: getPostUrl({ ...post, category: post.category ?? '' })
		}))
	};
}) satisfies PageLoad;
