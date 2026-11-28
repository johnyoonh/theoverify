import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { validateResearchMap } from '../src/map-data.mjs';

const root = new URL('../', import.meta.url);
const [template, css, app, rawData] = await Promise.all([
  readFile(new URL('web/map/index.html', root), 'utf8'),
  readFile(new URL('web/map/style.css', root), 'utf8'),
  readFile(new URL('web/map/app.mjs', root), 'utf8'),
  readFile(new URL('data/maps/divine-embodiment.json', root), 'utf8'),
]);
const data = validateResearchMap(JSON.parse(rawData));
const serialized = JSON.stringify(data).replace(/</g, '\\u003c');
const cssTag = /<link\b[^>]*href=["']\/?style\.css["'][^>]*>/;
const jsTag = /<script\b[^>]*src=["']\/?app\.mjs["'][^>]*>\s*<\/script>/;
if (!cssTag.test(template) || !jsTag.test(template)) throw new Error('Map asset tags are missing; refusing an incomplete build.');
const html = template.replace(cssTag, () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`)
  .replace(jsTag, () => `<script>globalThis.THEOVERIFY_DATA=${serialized};globalThis.THEOVERIFY_OFFLINE=true;</script>\n<script type="module">${app.replace(/<\/script/gi, '<\\/script')}</script>`);
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/index.html', root), html);
process.stdout.write('Built dist/index.html — self-contained map, no API key or network required for local interactions. External source links open only when selected.\n');
