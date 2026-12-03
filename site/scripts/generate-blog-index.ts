/**
 * 博客索引生成脚本
 *
 * 扫描构建输入快照中的 Markdown 文件，生成以下索引文件：
 * - all.json: 包含所有文章元数据的列表
 * - categories.json: 分类元数据
 */
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { PublicSiteConfig } from '../src/lib/config/schema.ts';
import { parsePostInstant } from '../src/lib/utils/datetime/post-date.ts';
import { Temporal, type TemporalTypes } from '../src/lib/utils/datetime/temporal.ts';
import { loadBlogYaml } from '../src/lib/utils/domain/blogYaml.ts';

interface IndexedPost {
	title: string;
	date: string;
	file: string;
	slug: string;
	categories: string[];
	tags?: string[];
	lastmod?: string;
	description?: string;
	cover?: string;
	cover_alt?: string;
	cover_source?: string;
	cover_source_link?: string;
}

const matterOptions = { engines: { yaml: loadBlogYaml } };

function serializePostDate(value: unknown, instant: TemporalTypes.Instant): string {
	if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
	const millisecondsOnly = instant.epochNanoseconds % 1_000_000n === 0n;
	return instant.toString({ fractionalSecondDigits: millisecondsOnly ? 3 : 'auto' });
}

function requiredEnv(name: string) {
	const value = process.env[name];
	if (!value) throw new Error(`缺少 ${name}，请通过构建输入准备脚本调用博客索引器`);
	return value;
}

// 服务端路径必须由构建输入准备阶段显式传入，禁止回写 static 或内容源。
const POSTS_DIR = requiredEnv('FUYAO_POSTS_SOURCE_DIR');

const BLOG_OUTPUT_DIR = requiredEnv('FUYAO_BLOG_OUTPUT_DIR');
const STATIC_OUTPUT_DIR = requiredEnv('FUYAO_STATIC_OUTPUT_DIR');

const OUTPUT_ALL = path.join(BLOG_OUTPUT_DIR, 'all.json');
const OUTPUT_CATEGORIES = path.join(BLOG_OUTPUT_DIR, 'categories.json');
const OUTPUT_RSS = path.join(STATIC_OUTPUT_DIR, 'blog/rss.xml');
const OUTPUT_SITEMAP = path.join(STATIC_OUTPUT_DIR, 'sitemap.xml');
const OUTPUT_MANIFEST = path.join(BLOG_OUTPUT_DIR, 'manifest.json');

// 确保输出目录存在
[BLOG_OUTPUT_DIR, path.dirname(OUTPUT_RSS), path.dirname(OUTPUT_SITEMAP)].forEach((dir) => {
	if (!fs.existsSync(dir)) {
		fs.mkdirSync(dir, { recursive: true });
	}
});

// 输出初始化信息
console.log('--- 路径配置 ---');
console.log(`项目根目录: ${process.cwd()}`);
console.log(`博文源码 (Source): ${POSTS_DIR}`);
console.log(`索引输出 (Blog Output): ${BLOG_OUTPUT_DIR}`);
console.log(`静态文件输出 (Static Output): ${STATIC_OUTPUT_DIR}`);
console.log('----------------\n');

const siteConfigPath = process.env.FUYAO_SITE_CONFIG_JSON;
if (!siteConfigPath) throw new Error('缺少 FUYAO_SITE_CONFIG_JSON，禁止从 VITE_* 读取构建配置');
const siteConfig: PublicSiteConfig = JSON.parse(fs.readFileSync(siteConfigPath, 'utf8'));
const siteUrl = siteConfig.site.url.replace(/\/$/, '');
const siteName = siteConfig.site.name;
const siteDescription = siteConfig.seo.description;

/**
 * 递归获取目录下的所有 Markdown 文件
 * @param dir - 目录路径
 * @param fileList - 文件列表（递归累积）
 * @param rootDir - 根目录路径
 * @returns 文件路径列表
 */
function getFiles(dir: string, fileList: string[] = [], rootDir = '') {
	if (!fs.existsSync(dir)) return [];

	const files = fs.readdirSync(dir);

	files.forEach((file) => {
		const filePath = path.join(dir, file);
		const stat = fs.statSync(filePath);

		if (stat.isDirectory()) {
			getFiles(filePath, fileList, rootDir || dir);
		} else {
			if (file.endsWith('.md') && !file.startsWith('_index')) {
				fileList.push(filePath);
			}
		}
	});
	return fileList;
}

/**
 * 从文件名生成默认 slug
 * @param relativePath - 文件相对路径
 * @returns URL 友好的 slug
 */
function generateSlugFromFilename(relativePath: string) {
	const filename = path.basename(relativePath, '.md');
	// 移除日期前缀（如 2023-05-19-）
	const withoutDate = filename.replace(/^\d{4}-\d{2}-\d{2}-/, '');
	// 转换为 URL 友好格式
	return withoutDate
		.toLowerCase()
		.replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, '-')
		.replace(/^-|-$/g, '');
}

/**
 * 检查是否为有效的 slug 格式
 * @param str - 要检查的字符串
 * @returns 是否为有效 slug
 */
function isValidSlug(str: string) {
	// 有效的 slug 只包含小写字母、数字、连字符和斜杠（用于嵌套分类）
	// 不包含中文、emoji 或其他 Unicode 字符（汉字范围 \u4e00-\u9fa5）
	return /^[a-z0-9-/]+$/.test(str);
}

/**
 * 构建分类数组
 * 合并物理目录路径和 frontmatter 中声明的分类
 * @param dirCategory - 从目录路径提取的主分类
 * @param frontmatterCategories - frontmatter 中的分类列表
 * @returns 去重后的分类数组
 */
function buildCategoriesArray(dirCategory: string, frontmatterCategories: unknown) {
	const categories = new Set<string>();

	// 1. 添加物理目录作为主分类
	if (dirCategory && dirCategory !== 'Uncategorized') {
		categories.add(dirCategory);
	}

	// 2. 添加 frontmatter 中的分类（仅添加有效的 slug 格式分类）
	if (Array.isArray(frontmatterCategories)) {
		frontmatterCategories.forEach((cat) => {
			if (typeof cat === 'string' && cat.trim()) {
				const normalizedCat = cat.trim();
				// 只添加有效的 slug 格式分类
				// 跳过与 dirCategory 相同或是其子级的分类
				if (
					isValidSlug(normalizedCat) &&
					normalizedCat !== dirCategory &&
					!dirCategory.startsWith(normalizedCat + '/') &&
					!normalizedCat.includes('/')
				) {
					categories.add(normalizedCat);
				}
			}
		});
	}

	return Array.from(categories);
}

// 主执行
try {
	console.log('正在扫描博客文章...');

	// 确保目录存在
	if (!fs.existsSync(POSTS_DIR)) {
		console.warn(`${POSTS_DIR} 不存在，跳过生成。`);
		process.exit(0);
	}

	// 1. 生成分类列表（递归扫描子目录）
	const categoriesList = [{ slug: 'All', title: 'All' }];

	/**
	 * 递归获取所有包含 Markdown 文件的目录
	 */
	function getCategoryDirs(dir: string, root = POSTS_DIR) {
		const items = fs.readdirSync(dir);
		let hasMd = false;
		const subDirs: string[] = [];

		items.forEach((item) => {
			const fullPath = path.join(dir, item);
			if (fs.statSync(fullPath).isDirectory()) {
				subDirs.push(fullPath);
			} else if (item.endsWith('.md')) {
				hasMd = true;
			}
		});

		// 如果当前目录有 MD 文件或是根目录下的直接子目录，将其视为分类
		const relativePath = path.relative(root, dir);
		if (relativePath && (hasMd || !relativePath.includes(path.sep))) {
			let title = path.basename(dir);
			const indexFile = path.join(dir, '_index.md');
			if (fs.existsSync(indexFile)) {
				try {
					const content = fs.readFileSync(indexFile, 'utf-8');
					const { data } = matter(content, matterOptions);
					if (data.title) title = data.title;
				} catch (e) {
					console.warn(`读取 ${indexFile} 失败:`, e instanceof Error ? e.message : String(e));
				}
			}
			// 避免重复添加
			if (!categoriesList.some((c) => c.slug === relativePath)) {
				categoriesList.push({ slug: relativePath, title });
			}
		}

		subDirs.forEach((sub) => getCategoryDirs(sub, root));
	}

	getCategoryDirs(POSTS_DIR);
	// 按 slug 排序，保证稳定性
	categoriesList.sort((a, b) => {
		if (a.slug === 'All') return -1;
		if (b.slug === 'All') return 1;
		return a.slug.localeCompare(b.slug);
	});

	const allFiles = getFiles(POSTS_DIR);
	const indexedPosts: { post: IndexedPost; instant: TemporalTypes.Instant }[] = [];

	allFiles.forEach((filePath) => {
		try {
			const content = fs.readFileSync(filePath, 'utf-8');
			const { data } = matter(content, matterOptions);

			// 获取相对路径
			const relativePath = path.relative(POSTS_DIR, filePath);

			// 从文件夹名称提取分类
			const dirName = path.dirname(relativePath);
			const dirCategory = dirName === '.' ? 'Uncategorized' : dirName;

			// 构建分类数组
			const categories = buildCategoriesArray(dirCategory, data.categories);

			// 仅包含非草稿
			if (!data.draft) {
				const instant = parsePostInstant(data.date);
				if (!instant) throw new Error('date 无效');
				const post: IndexedPost = {
					title: data.title || path.basename(filePath, '.md'),
					date: serializePostDate(data.date, instant),
					file: relativePath,
					slug: data.slug || generateSlugFromFilename(relativePath),
					categories: categories,
					tags: data.tags || []
				};

				// 可选字段：仅在非空时添加
				const modified = parsePostInstant(data.lastmod);
				if (modified) post.lastmod = serializePostDate(data.lastmod, modified);
				if (data.description || data.summary) post.description = data.description || data.summary;
				if (data.cover) post.cover = data.cover;
				if (data.cover_alt) post.cover_alt = data.cover_alt;
				if (data.cover_source) post.cover_source = data.cover_source;
				if (data.cover_source_link) post.cover_source_link = data.cover_source_link;

				// 移除空数组或空字符串类型的默认值，如果它们在逻辑上代表“无”
				if (post.tags?.length === 0) delete post.tags;

				indexedPosts.push({ post, instant });
			}
		} catch (err) {
			console.error(`处理 ${filePath} 时出错:`, err);
		}
	});

	// 按日期降序排序
	indexedPosts.sort((a, b) => Temporal.Instant.compare(b.instant, a.instant));
	const posts = indexedPosts.map(({ post }) => post);
	const generatedAt = Temporal.Now.instant();
	const generatedTimestamp = generatedAt.toString({ fractionalSecondDigits: 3 });

	// 写入文件
	fs.writeFileSync(OUTPUT_ALL, JSON.stringify(posts, null, 2));
	fs.writeFileSync(OUTPUT_CATEGORIES, JSON.stringify(categoriesList, null, 2));
	fs.writeFileSync(
		OUTPUT_MANIFEST,
		JSON.stringify(
			{
				schemaVersion: 1,
				generatedAt: generatedTimestamp,
				postCount: posts.length,
				categoryCount: categoriesList.length
			},
			null,
			2
		)
	);

	// 删除旧文件
	const OLD_FILES = [path.join(POSTS_DIR, 'latest.json'), path.join(POSTS_DIR, 'archive.json')];
	OLD_FILES.forEach((f) => {
		if (fs.existsSync(f)) {
			fs.unlinkSync(f);
			console.log(`- 已清理旧文件: ${path.basename(f)}`);
		}
	});

	console.log(`成功生成索引:`);
	console.log(`- 全部文章 (All): ${posts.length}`);
	console.log(`- 分类数量 (Categories): ${categoriesList.length}`);

	// --- 生成 RSS Feed ---
	console.log('正在生成 RSS Feed...');

	function escapeXml(text: string) {
		return (text || '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&apos;');
	}

	function formatRfc822Date(instant: TemporalTypes.Instant) {
		return new Date(instant.epochMilliseconds).toUTCString();
	}

	const rssItems = indexedPosts
		.map(({ post, instant }) => {
			const primaryCategory = post.categories?.[0] || '';
			const postUrl = primaryCategory
				? `${siteUrl}/blog/${primaryCategory}/${post.slug}/`
				: `${siteUrl}/blog/${post.slug}/`;

			const pubDate = formatRfc822Date(instant);
			const description = post.description || post.title;
			const categoryTags = (post.categories || [])
				.map((cat) => `        <category>${escapeXml(cat)}</category>`)
				.join('\n');

			return `    <item>
        <title>${escapeXml(post.title)}</title>
        <link>${postUrl}</link>
        <guid isPermaLink="true">${postUrl}</guid>
        <pubDate>${pubDate}</pubDate>
        <description>${escapeXml(description)}</description>
${categoryTags}
    </item>`;
		})
		.join('\n');

	const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
    <channel>
        <title>${escapeXml(siteName)}</title>
        <link>${siteUrl}</link>
        <description>${escapeXml(siteDescription)}</description>
        <language>zh-CN</language>
        <lastBuildDate>${formatRfc822Date(generatedAt)}</lastBuildDate>
        <atom:link href="${siteUrl}/blog/rss.xml" rel="self" type="application/rss+xml"/>
${rssItems}
    </channel>
</rss>`;

	fs.writeFileSync(OUTPUT_RSS, rss);
	console.log(`- RSS 已生成: ${path.relative(process.cwd(), OUTPUT_RSS)}`);

	// --- 生成 Sitemap ---
	console.log('正在生成 Sitemap...');

	const staticPages = [
		{ loc: `${siteUrl}/home/`, priority: '1.0' },
		{ loc: `${siteUrl}/blog/`, priority: '0.8' },
		{ loc: `${siteUrl}/pay/`, priority: '0.8' },
		{ loc: `${siteUrl}/friends/`, priority: '0.8' }
	].map((p) => ({
		...p,
		changefreq: 'daily',
		lastmod: generatedTimestamp
	}));

	const blogSitemapEntries = posts.flatMap((post) => {
		const lastmod = post.lastmod ?? post.date;
		const cats = post.categories || [];
		if (cats.length === 0) {
			return [
				{
					loc: `${siteUrl}/blog/${post.slug}/`,
					changefreq: 'weekly',
					priority: '0.6',
					lastmod
				}
			];
		}
		return cats.map((category) => ({
			loc: `${siteUrl}/blog/${category}/${post.slug}/`,
			changefreq: 'weekly',
			priority: '0.6',
			lastmod
		}));
	});

	const allSitemapUrls = [...staticPages, ...blogSitemapEntries];
	const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allSitemapUrls
	.map(
		(url) => `    <url>
        <loc>${url.loc}</loc>
        <lastmod>${url.lastmod}</lastmod>
        <changefreq>${url.changefreq}</changefreq>
        <priority>${url.priority}</priority>
    </url>`
	)
	.join('\n')}
</urlset>`;

	fs.writeFileSync(OUTPUT_SITEMAP, sitemap);
	console.log(`- Sitemap 已生成: ${path.relative(process.cwd(), OUTPUT_SITEMAP)}`);

	// --- 生成 Search Index (包含全文) ---
	console.log('正在生成 Search Index...');

	function stripMarkdown(markdown: string) {
		if (!markdown) return '';
		// 简单的 Markdown 去除逻辑
		return (
			markdown
				// 移除 Frontmatter (已被移除，但防万一)
				.replace(/^---[\s\S]*?---\s*/, '')
				// 移除标题 #
				.replace(/^#+\s+/gm, '')
				// 移除链接 [text](url) -> text
				.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
				// 移除图片 ![alt](url) -> alt
				.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
				// 移除粗体/斜体
				.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
				// 移除代码块
				.replace(/```[\s\S]*?```/g, '')
				// 移除行内代码
				.replace(/`([^`]+)`/g, '$1')
				// 移除 HTML 标签
				.replace(/<[^>]+>/g, '')
				// 移除多余空白
				.replace(/\s+/g, ' ')
				.trim()
		);
	}

	const searchIndex = allFiles
		.map((filePath) => {
			try {
				const content = fs.readFileSync(filePath, 'utf-8');
				const { data, content: markdownBody } = matter(content, matterOptions);

				if (data.draft || !parsePostInstant(data.date)) return null;

				const relativePath = path.relative(POSTS_DIR, filePath);
				const dirName = path.dirname(relativePath);
				const dirCategory = dirName === '.' ? 'Uncategorized' : dirName;
				const categories = buildCategoriesArray(dirCategory, data.categories);

				return {
					title: data.title || path.basename(filePath, '.md'),
					slug: data.slug || generateSlugFromFilename(relativePath),
					categories: categories,
					tags: data.tags || [],
					description: data.description || data.summary || '',
					content: stripMarkdown(markdownBody)
				};
			} catch {
				return null;
			}
		})
		.filter((item) => item !== null);

	const OUTPUT_SEARCH = path.join(BLOG_OUTPUT_DIR, 'search.json');
	fs.writeFileSync(OUTPUT_SEARCH, JSON.stringify(searchIndex, null, 2));
	console.log(`- Search Index 已生成: ${path.relative(process.cwd(), OUTPUT_SEARCH)}`);
} catch (e) {
	console.error('生成索引时出错:', e);
	process.exitCode = 1;
}
