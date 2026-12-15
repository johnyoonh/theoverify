import { portableHtml } from './report.mjs';
import { parseFlags, readJson, writePrivate } from './io.mjs';
import { invariant } from './contract.mjs';
try {
  const a = parseFlags(process.argv.slice(2),['--input','--output','--human-attestations','--editor-trust']);
  invariant(a['--input'] && a['--output'],'input/output required');
  invariant(Boolean(a['--human-attestations'])===Boolean(a['--editor-trust']),'both review files required');
  const reviewInputs=a['--human-attestations']?{
    attestations:await readJson(a['--human-attestations']),
    trust:await readJson(a['--editor-trust'])
  }:undefined;
  await writePrivate(a['--output'],portableHtml(await readJson(a['--input'],20_000_000),reviewInputs));
} catch {
  console.error('Invalid report or output path; no content logged.');
  process.exitCode=1;
}
