import { readFile } from 'node:fs/promises';
import { validateRequest, hash, invariant } from './contract.mjs';
import { createReport } from './verify.mjs';
import { createLiveSession } from './live.mjs';
import { readJson, writePrivate, parseFlags } from './io.mjs';
import { PROVIDER_IDS } from './providers.mjs';
import { loadRegistry } from '../catalog.mjs';

try {
  const a = parseFlags(process.argv.slice(2), ['--input','--output','--verifier','--model','--max-attempts'], ['--live']);
  invariant(a['--input'] && a['--output'], 'input/output required');
  const mode = a['--verifier'] ?? 'local';
  const liveProvider = PROVIDER_IDS.includes(mode);
  invariant(mode === 'local' || liveProvider, 'invalid verifier mode');
  invariant(liveProvider || (!a['--live'] && !a['--max-attempts'] && !a['--model']), 'invalid verifier mode');
  const request = validateRequest(await readJson(a['--input']));
  const registry = await loadRegistry();
  const registryBytes = await readFile(new URL('../../data/bfm2000/claims.json', import.meta.url),'utf8');
  let liveSession;
  if (liveProvider) {
    try {
      liveSession = await createLiveSession({
        live: a['--live'], provider: mode, model: a['--model'],
        rights: request.rights, maxRequests: Number(a['--max-attempts']),
      });
    } catch {
      console.error('Live verifier blocked: check explicit authorization, budget, pinned build/model, and key.');
    }
  }
  const report = await createReport(request, { liveSession, blocked: liveProvider && !liveSession,
    sourceRegistryVersion: registry.registry_id, sourceRegistryFingerprint: hash(registryBytes) });
  await writePrivate(a['--output'], JSON.stringify(report, null, 2) + '\n');
  if (liveProvider && (!liveSession || report.segments.some(s => s.local.abstention ||
    s.semantic.some(x => x.execution !== 'live')))) process.exitCode = 2;
} catch {
  console.error('Invalid request, CLI arguments, registry, or output path; no content logged.');
  process.exitCode = 1;
}
