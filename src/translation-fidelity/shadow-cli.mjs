import { compareShadowRuns } from './shadow-comparison.mjs';
import { demoShadowRuns } from './shadow-fixture.mjs';
import { parseFlags, readJson, writePrivate } from './io.mjs';

try {
  const args = parseFlags(process.argv.slice(2), ['--request','--runs','--output'], ['--demo']);
  if (!args['--output'] || (args['--demo'] ? args['--request'] || args['--runs'] : !args['--request'] || !args['--runs']))
    throw new Error('usage');
  const {request,runs} = args['--demo'] ? await demoShadowRuns() :
    { request: await readJson(args['--request']), runs: await readJson(args['--runs'], 4_000_000) };
  const report = compareShadowRuns(request, runs);
  await writePrivate(args['--output'], JSON.stringify(report,null,2)+'\n');
  console.log('Draft shadow comparison written; no provider called; release remains blocked.');
} catch {
  console.error('Shadow comparison failed: check arguments, schema, hashes, file sizes, and private output path. No provider called.');
  process.exitCode = 1;
}
