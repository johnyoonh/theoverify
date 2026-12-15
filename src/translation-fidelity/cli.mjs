import { readFile } from 'node:fs/promises';
import { validateRequest, hash, invariant } from './contract.mjs';
import { createReport } from './verify.mjs';
import { createLiveSession } from './live.mjs';
import { readJson, writePrivate, parseFlags } from './io.mjs';
import { loadRegistry } from '../catalog.mjs';

try {
  const a = parseFlags(process.argv.slice(2), ['--input','--output','--verifier','--max-attempts'], ['--live']);
  invariant(a['--input'] && a['--output'], 'input/output required');
  const mode = a['--verifier'] ?? 'local';
  invariant(['local','jev'].includes(mode) && (mode === 'jev' || !a['--live'] && !a['--max-attempts']),
    'invalid verifier mode');
  const request = validateRequest(await readJson(a['--input']));
  const registry = await loadRegistry();
  const registryBytes = await readFile(new URL('../../data/bfm2000/claims.json', import.meta.url),'utf8');
  let liveSession;
  if (mode === 'jev') {
    try { liveSession = await createLiveSession({ live: a['--live'], rights: request.rights,
      maxRequests: Number(a['--max-attempts']) }); }
    catch { console.error('Jev blocked: check explicit authorization, budget, pinned build, and key.'); }
  }
  const report = await createReport(request, { liveSession, blocked: mode === 'jev' && !liveSession,
    sourceRegistryVersion: registry.registry_id, sourceRegistryFingerprint: hash(registryBytes) });
  await writePrivate(a['--output'], JSON.stringify(report, null, 2) + '\n');
  if (mode === 'jev' && (!liveSession || report.segments.some(s => s.local.abstention ||
    s.semantic.some(x => x.execution !== 'live')))) process.exitCode = 2;
} catch {
  console.error('Invalid request, CLI arguments, registry, or output path; no content logged.');
  process.exitCode = 1;
}
