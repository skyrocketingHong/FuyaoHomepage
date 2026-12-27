import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { glassSchema } from '../site/src/lib/utils/effect/glassConfig.ts';
const filepath = 'site/theme.config.schema.json';
const schema = {
	$schema: 'https://json-schema.org/draft/2020-12/schema',
	title: 'Fuyao Homepage theme configuration',
	type: 'object',
	additionalProperties: false,
	properties: { glass: glassSchema() }
};
writeFileSync(
	filepath,
	await format(JSON.stringify(schema), { ...(await resolveConfig(filepath)), filepath })
);
