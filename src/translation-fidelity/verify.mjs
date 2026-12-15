import { SCHEMA, METHOD, JEV_REVISION, VERDICTS, hash, digest, isHash, isObject,
  invariant, validateRequest, review, jobsFor, verifierInput } from './contract.mjs';
import { localChecks } from './local.mjs';
import { isLiveSession } from './live.mjs';
import { resolveProviderSpec } from './providers.mjs';

const probability = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1;
export function normalizeResult(job, result, mode, provenance) {
  const input = verifierInput(job);
  invariant(isObject(result) && result.claim === input.claim && VERDICTS.includes(result.verdict) &&
    Array.isArray(result.evidenceIds) && new Set(result.evidenceIds).size === result.evidenceIds.length &&
    result.evidenceIds.every(id => input.evidence.some(e => e.id === id)), 'invalid verifier result');
  if (result.probabilities !== undefined) {
    const p = result.probabilities;
    invariant(isObject(p) && Object.keys(p).length === 3 && VERDICTS.every(v => probability(p[v])) &&
      Math.abs(VERDICTS.reduce((n,v) => n+p[v],0)-1) <= 0.0100001 &&
      p[result.verdict] + 0.000001 >= Math.max(...VERDICTS.map(v => p[v])), 'invalid probabilities');
  }
  invariant(result.confidence === undefined || probability(result.confidence), 'invalid confidence');
  if (mode === 'live') {
    const spec = resolveProviderSpec(provenance.backend, provenance.model);
    const modelOk = result.model === provenance.model ||
      (spec.allowsUnreturnedModelIdentity && result.model === undefined &&
        result.raw?.requestedModel === provenance.model && result.raw?.modelIdentity === 'not_returned');
    invariant(result.provider === spec.id && result.cacheHit !== true && modelOk &&
      result.rubricFingerprint === provenance.rubric_fingerprint, 'unexpected live provider/model/rubric');
    if (spec.requiresProbabilities) {
      invariant(result.probabilities !== undefined && result.confidence !== undefined, 'missing Jev uncertainty');
    }
  }
  // A positive/negative answer without linked evidence is not usable. Do not
  // turn a missing attribution or a failed provider call into a verdict.
  if (result.verdict !== 'insufficient' && result.evidenceIds.length === 0)
    throw new TypeError('missing supporting or contradicting evidence');
  const evidence = job.evidence.filter(e => result.evidenceIds.includes(e.id));
  return { ...job, execution: mode, verdict: result.verdict,
    attributed_evidence: evidence, probabilities: result.probabilities ?? null,
    confidence: result.confidence ?? null, uncertainty: result.verdict === 'insufficient'
      ? 'Evidence does not establish or directly contradict the claim.' : 'Automated evidence judgment; uncalibrated and subject to human review.',
    review: review(), request_hash: digest(input),
    response_hash: digest({ claim: result.claim, verdict: result.verdict,
      probabilities: result.probabilities ?? null, confidence: result.confidence ?? null,
      evidenceIds: result.evidenceIds, provider: mode === 'live' ? provenance.backend : 'fixture',
      model: provenance.model, rubric: provenance.rubric_fingerprint }) };
}
const unavailable = (job, reason) => ({ ...job, execution: 'unavailable', verdict: null,
  attributed_evidence: [], probabilities: null, confidence: null,
  uncertainty: reason, review: review(), request_hash: digest(verifierInput(job)), response_hash: null });

/** Provider-independent Verifier / optional BatchVerifier contract from jev-ground. */
export async function verifyJobs(jobs, verifier, mode, provenance, liveSession) {
  const inputs = jobs.map(verifierInput);
  try {
    invariant(typeof verifier?.verify === 'function', 'missing verifier');
    if (mode === 'live') invariant(isLiveSession(liveSession) && liveSession.verifier === verifier &&
      liveSession.provenance === provenance, 'unregistered live session');
    const results = typeof verifier.verifyMany === 'function'
      ? await verifier.verifyMany(inputs) : await Promise.all(inputs.map(i => verifier.verify(i)));
    invariant(Array.isArray(results) && results.length === jobs.length, 'wrong result count');
    return jobs.map((job,i) => {
      try { return normalizeResult(job, results[i], mode, provenance); }
      catch { return unavailable(job, 'Invalid or unattributed provider result; no semantic verdict.'); }
    });
  } catch {
    // Never echo provider errors (may contain keys, URLs, private text).
    return jobs.map(job => unavailable(job, 'Provider unavailable, budget blocked, or malformed batch; no semantic verdict.'));
  }
}

export function fixtureProvenance() {
  return { backend: 'offline_fixture', model: null, model_fingerprint: null,
    rubric_fingerprint: null, checkpoint_fingerprint: null, dependency_revision: null };
}
export const liveProvenance = ({ backend = 'jev', model, rubricFingerprint, buildFingerprint }) => {
  const spec = resolveProviderSpec(backend, model);
  invariant(isHash(rubricFingerprint) && isHash(buildFingerprint), 'explicit pinned model and fingerprints required');
  return { backend: spec.id, model, model_fingerprint: hash(model),
    rubric_fingerprint: rubricFingerprint, checkpoint_fingerprint: buildFingerprint,
    dependency_revision: JEV_REVISION };
};

export async function createReport(request, { fixtureVerifier, liveSession, blocked = false,
  sourceRegistryVersion = 'not_assessed', sourceRegistryFingerprint = null } = {}) {
  validateRequest(request);
  invariant(!(fixtureVerifier && liveSession), 'cannot mix fixture and live');
  invariant(!liveSession || isLiveSession(liveSession), 'unregistered live session');
  const mode = liveSession ? 'live' : fixtureVerifier ? 'offline_fixture' : blocked ? 'unavailable' : 'not_requested';
  const provenance = liveSession?.provenance ?? (fixtureVerifier ? fixtureProvenance() : null);
  const verifier = liveSession?.verifier ?? fixtureVerifier;
  const segments = [];
  const start = performance.now();
  for (const s of request.segments) {
    const local = localChecks(request, s);
    const semantic = [];
    if (!local.abstention && mode !== 'not_requested') {
      const jobs = jobsFor(s);
      // Only identical evidence is batched. Never union opposite directions.
      for (const direction of ['source_to_back', 'back_to_source']) {
        const group = jobs.filter(j => j.direction === direction);
        if (group.length) semantic.push(...(verifier ? await verifyJobs(group, verifier, mode, provenance, liveSession)
          : group.map(j => unavailable(j, 'Live execution blocked; no semantic verdict.'))));
      }
    }
    segments.push({ segment_id: s.segment_id, local, semantic, review: review(),
      release_blocked: true, confessional_comparison: null });
  }
  return { schema_version: SCHEMA, request, request_hash: digest(request),
    method: METHOD, source_registry: { version: sourceRegistryVersion, fingerprint: sourceRegistryFingerprint },
    semantic_mode: mode, provenance, execution: { attempts: liveSession?.budget.snapshot.requestsReserved ?? 0,
      latency_ms: liveSession ? Math.round(performance.now() - start) : null, actual_cost_usd: null },
    review: review(), release_blocked: true, confessional_comparison: null, segments };
}
