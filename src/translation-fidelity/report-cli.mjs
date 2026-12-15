import { portableHtml } from './report.mjs';
import { parseFlags, readJson, writePrivate } from './io.mjs';
import { invariant } from './contract.mjs';
try {
  const a = parseFlags(process.argv.slice(2),['--input','--output']);
  invariant(a['--input'] && a['--output'],'input/output required');
  await writePrivate(a['--output'],portableHtml(await readJson(a['--input'],20_000_000)));
} catch {
  console.error('Invalid report or output path; no content logged.');
  process.exitCode=1;
}
