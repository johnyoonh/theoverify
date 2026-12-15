import { digest, isHash, isObject, invariant, validateRequest, review, jobsFor, verifierInput } from './contract.mjs';
import { localChecks } from './local.mjs';
import { normalizeResult, fixtureProvenance } from './verify.mjs';

const RUN_SCHEMA = 'theoverify.shadow-run.v1';
const REPORT_SCHEMA = 'theoverify.shadow-comparison.v1';
const label = s => typeof s === 'string' && /^[A-Za-z0-9._:/-]{1,128}$/.test(s);
const modes = ['offline_fixture', 'imported_unverified'];
const rowKey = (segmentId, claimId) => JSON.stringify([segmentId, claimId]);

// Only prepared inputs are suitable for a trusted LOCAL operator; never publish them.
export function prepareShadowJobs(request) {
  validateRequest(request);
  const jobs = [], abstentions = [];
  for (const segment of request.segments) {
    const local = localChecks(request, segment);
    if (local.abstention) {
      abstentions.push({ segment_id: segment.segment_id, reason: local.abstention });
      continue;
    }
    for (const job of jobsFor(segment)) {
      const input = verifierInput(job);
      jobs.push({ segment_id: segment.segment_id, claim_id: job.claim_id,
        direction: job.direction, input_hash: digest(input), input, job });
    }
  }
  return { request_hash: digest(request), jobs, abstentions };
}

// This function consumes records; it has no provider credentials or network path.
// Imported provenance is self-reported, never equivalent to a trusted live session.
export function compareShadowRuns(request, runs) {
  const prepared = prepareShadowJobs(request);
  invariant(Array.isArray(runs) && runs.length >= 2 && runs.length <= 6, 'two to six runs required');
  const expected = new Map(prepared.jobs.map(j => [rowKey(j.segment_id, j.claim_id), j]));
  const seen = new Set();
  const indexed = runs.map(run => {
    invariant(isObject(run) && run.schema_version === RUN_SCHEMA && label(run.id) &&
      !seen.has(run.id) && modes.includes(run.mode) && label(run.provider) &&
      label(run.requested_model) && isHash(run.rubric_fingerprint) &&
      run.request_hash === prepared.request_hash && Array.isArray(run.rows) &&
      run.rows.length <= expected.size, 'invalid or unmatched shadow run');
    seen.add(run.id);
    const rows = new Map();
    for (const row of run.rows) {
      invariant(isObject(row) && label(row.segment_id) && label(row.claim_id), 'invalid shadow row');
      const key = rowKey(row.segment_id, row.claim_id);
      invariant(expected.has(key) && !rows.has(key) &&
        row.input_hash === expected.get(key).input_hash, 'duplicate, unknown or mismatched shadow job');
      rows.set(key, row);
    }
    return { run, rows };
  });
  const rows = prepared.jobs.map(j => {
    const judgments = indexed.map(({run, rows}) => {
      const row = rows.get(rowKey(j.segment_id, j.claim_id));
      const unavailable = reason => ({ run_id: run.id, status: 'unavailable', reason,
        verdict: null, probabilities: null, confidence: null, evidence_ids: [] });
      if (!row) return unavailable('missing_row');
      if (row.status !== 'available') return unavailable('provider_unavailable');
      try {
        const result = row.result;
        invariant(isObject(result), 'missing result');
        if (run.mode === 'imported_unverified') {
          invariant(result.provider === run.provider && result.rubricFingerprint === run.rubric_fingerprint &&
            result.cacheHit !== true && result.probabilities !== undefined && result.confidence !== undefined &&
            (result.model === undefined || result.model === run.requested_model), 'unmatched imported provenance');
        }
        const finding = normalizeResult(j.job, result, 'offline_fixture', fixtureProvenance());
        return { run_id: run.id, status: 'available', verdict: finding.verdict,
          probabilities: finding.probabilities, confidence: finding.confidence,
          evidence_ids: finding.attributed_evidence.map(e => e.id),
          echoed_model: run.mode === 'imported_unverified' ? (result.model ?? null) : null };
      } catch { return unavailable('invalid_result'); }
    });
    const available = judgments.filter(j => j.status === 'available');
    return { segment_id: j.segment_id, claim_id: j.claim_id, direction: j.direction,
      input_hash: j.input_hash, judgments, comparable: available.length >= 2,
      disagreement: available.length >= 2 ? new Set(available.map(j => j.verdict)).size > 1 : null };
  });
  return { schema_version: REPORT_SCHEMA, request_hash: prepared.request_hash,
    interpretation: 'research_diagnostics_only_unverified_provenance', review: review(),
    release_blocked: true, confessional_comparison: null,
    runs: indexed.map(({run}) => ({ id: run.id, mode: run.mode, provider: run.provider,
      requested_model: run.requested_model, rubric_fingerprint: run.rubric_fingerprint,
      provenance_verified: false })),
    abstentions: prepared.abstentions, rows,
    counts: { jobs: rows.length, locally_abstained_segments: prepared.abstentions.length,
      comparable: rows.filter(r => r.comparable).length,
      disagreements: rows.filter(r => r.disagreement === true).length,
      unavailable_judgments: rows.reduce((n,r) => n+r.judgments.filter(j => j.status === 'unavailable').length, 0) } };
}
