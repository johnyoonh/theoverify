import { demoRequest, fixtureVerifier } from './fixture.mjs';
import { createReport } from './verify.mjs';
import { portableHtml } from './report.mjs';
import { writePrivate } from './io.mjs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from './contract.mjs';
import { loadRegistry } from '../catalog.mjs';

try {
  const dir = process.argv[2];
  if (!dir || process.argv.length!==3) throw new Error('output directory required');
  await mkdir(dir,{mode:0o700});
  const request=demoRequest(), registry=await loadRegistry();
  const report=await createReport(request,{fixtureVerifier,sourceRegistryVersion:registry.registry_id,
    sourceRegistryFingerprint:hash(await readFile(new URL('../../data/bfm2000/claims.json',import.meta.url),'utf8'))});
  await writePrivate(join(dir,'request.json'),JSON.stringify(request,null,2)+'\n');
  await writePrivate(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  await writePrivate(join(dir,'report.html'),portableHtml(report));
  console.log('Created offline non-gold fixture comparison; no provider calls.');
} catch {
  console.error('Demo requires a new local output directory; no content logged.');
  process.exitCode=1;
}
