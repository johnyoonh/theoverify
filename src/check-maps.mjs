import { readFile } from 'node:fs/promises';
import { validateResearchMap } from './map-data.mjs';

try {
  const data = validateResearchMap(JSON.parse(await readFile(new URL('../data/maps/divine-embodiment.json', import.meta.url), 'utf8')));
  process.stdout.write(`Validated ${data.cases.length} draft research cases and ${data.sources.length} source references. Human theological review remains pending.\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
