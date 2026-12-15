// Minimal real SDK/API smoke, shared evidence, two contrastive original claims.
// No mock path; no automatic retries. Run only with separate live authorization.
import { createLiveSession } from './live.mjs';
import { verifyJobs } from './verify.mjs';
import { span, invariant } from './contract.mjs';
import { parseFlags, writePrivate } from './io.mjs';
import { PROVIDER_IDS, SMOKE_CAPS } from './providers.mjs';

const SAFE_BLOCK_REASONS = new Set([
  'live authorization missing',
  'unsupported provider',
  'pinned model required',
  'unlisted provider model',
  'missing key',
  'smoke allows synthetic_non_gold only',
  'smoke requires bounded requests',
  'missing budget configuration',
  'pinned clean jev-ground checkout required',
  'unexpected dependency',
]);

try {
  const a = parseFlags(process.argv.slice(2), ['--output','--provider','--model'], ['--live']);
  invariant(a['--output'], 'output required');
  const provider = a['--provider'] ?? (process.env.DECISION_PROVIDER?.trim() || 'liquid');
  invariant(PROVIDER_IDS.includes(provider), 'unsupported provider');
  const maxRequests = SMOKE_CAPS.maxRequestsByProvider[provider];
  let session;
  try {
    session = await createLiveSession({
      live: a['--live'], provider, model: a['--model'],
      rights: 'synthetic_non_gold', maxRequests, smoke: true,
    });
  } catch (err) {
    const reason = SAFE_BLOCK_REASONS.has(err?.message)
      ? err.message
      : 'Missing authorization, budget, key, or pinned dependency.';
    await writePrivate(a['--output'], JSON.stringify({ status: 'BLOCKED', provider, attempts: 0,
      reason }, null, 2) + '\n');
    process.exitCode = 2;
  }
  if (session) {
    const evidence = [{ id: 'e0', field: 'source', ...span('The speaker said that the Son did not condemn the visitor.') }];
    const claims = ['The speaker said that the Son did not condemn the visitor.',
      'The speaker said that the Son condemned the visitor.'];
    const jobs = claims.map((claim,i) => ({ direction: 'back_to_source', claim_id: 'control:' + i,
      claim_field: 'back_translation', claim: span(claim), evidence, extraction: 'synthetic_non_gold_control' }));
    const start = performance.now();
    const results = await verifyJobs(jobs, session.verifier, 'live', session.provenance, session);
    const attempts = session.budget.snapshot.requestsReserved;
    const passed = attempts === maxRequests && results.every(r => r.execution === 'live' &&
      r.attributed_evidence.some(e => e.id === 'e0')) &&
      results[0].verdict === 'supported' && results[1].verdict === 'contradicted';
    const status = passed ? 'PASS' : results.every(r => r.execution === 'live') ? 'FAIL' : 'BLOCKED';
    await writePrivate(a['--output'], JSON.stringify({ status, fixture: 'synthetic_non_gold',
      provenance: session.provenance, attempts, latency_ms: Math.round(performance.now()-start),
      actual_cost_usd: null, results }, null, 2) + '\n');
    if (!passed) process.exitCode = 2;
  }
} catch {
  console.error('Live smoke could not produce a private result file; no content logged.');
  process.exitCode = 1;
}
