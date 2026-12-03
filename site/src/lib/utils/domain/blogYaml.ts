/** 博客日期由 Temporal 校验，保留 YAML 时间戳原值及其小数精度。 */
import { DEFAULT_SCHEMA, load, Type, types } from 'js-yaml';

const blogSchema = DEFAULT_SCHEMA.extend({
	implicit: [
		new Type('tag:yaml.org,2002:timestamp', {
			kind: 'scalar',
			resolve: types.timestamp.resolve,
			construct: (value) => value
		})
	]
});

export function loadBlogYaml(source: string): Record<string, unknown> {
	const data = load(source, { schema: blogSchema });
	return data && typeof data === 'object' && !Array.isArray(data)
		? (data as Record<string, unknown>)
		: {};
}
