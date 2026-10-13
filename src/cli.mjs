#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { loadRegistry } from './catalog.mjs';
import { assessExplicitResponses } from './assess.mjs';

const HELP = 'TheoVerify v0.1 — research only (all claims unreviewed)\n' +
  '  node src/cli.mjs check            Validate BF&M source registry\n' +
  '  node src/cli.mjs claims           List draft propositions and sources\n' +
  '  node src/cli.mjs assess FILE.json Evaluate explicit choices only\n';

export async function main(argv = process.argv.slice(2)) {
  const [command, file, ...extra] = argv;
  if (!command || command === '--help' || command === 'help') { process.stdout.write(HELP); return; }
  if (!['check', 'claims', 'assess'].includes(command) || extra.length || (command !== 'assess' && file)) {
    throw new TypeError(HELP);
  }
  const registry = await loadRegistry();
  if (command === 'check') {
    process.stdout.write('Validated ' + registry.claims.length + ' draft claims across ' +
      registry.covered_articles.length + ' BF&M articles (NOT expert-reviewed).\n');
    return;
  }
  if (command === 'claims') {
    for (const c of registry.claims) {
      process.stdout.write(c.id + ' [' + c.review.status + '] ' + c.proposition + '\n' +
        '  ' + c.source.locator + ' (' + c.source.revision + ') — ' + c.source.url + '\n');
    }
    return;
  }
  if (!file) throw new TypeError('Missing FILE.json\n' + HELP);
  const input = JSON.parse(await readFile(file, 'utf8'));
  process.stdout.write(JSON.stringify(assessExplicitResponses(registry, input), null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
