import { digest } from './contract.mjs';
import { demoRequest, fixtureVerifier } from './fixture.mjs';
import { prepareShadowJobs } from './shadow-comparison.mjs';

export async function demoShadowRuns() {
  const request = demoRequest();
  const prepared = prepareShadowJobs(request);
  const runs = [];
  for (const [id, verifier] of [
    ['reference_fixture', fixtureVerifier],
    ['insufficient_control', { async verify({claim}) { return {claim, verdict:'insufficient', evidenceIds:[]}; } }]
  ]) {
    const rows = [];
    for (const job of prepared.jobs) {
      rows.push({ segment_id: job.segment_id, claim_id: job.claim_id, input_hash: job.input_hash,
        status: 'available', result: await verifier.verify(job.input) });
    }
    runs.push({ schema_version: 'theoverify.shadow-run.v1', id, mode: 'offline_fixture',
      provider: 'fixture', requested_model: id, rubric_fingerprint: digest(id),
      request_hash: prepared.request_hash, rows });
  }
  return { request, runs };
}
