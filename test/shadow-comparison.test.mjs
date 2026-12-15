import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareShadowJobs, compareShadowRuns } from '../src/translation-fidelity/shadow-comparison.mjs';
import { demoShadowRuns } from '../src/translation-fidelity/shadow-fixture.mjs';

test('aligned bidirectional fixture comparison preserves abstention and draft status', async () => {
  const {request,runs} = await demoShadowRuns();
  const prepared = prepareShadowJobs(request);
  assert.equal(prepared.jobs.length,10);
  const report = compareShadowRuns(request,runs);
  assert.equal(report.counts.jobs,10);
  assert.equal(report.counts.comparable,10);
  assert.equal(report.counts.locally_abstained_segments,1);
  assert.ok(report.counts.disagreements > 0);
  assert.equal(report.review.status,'draft_unreviewed');
  assert.equal(report.release_blocked,true);
  assert.equal(report.confessional_comparison,null);
  assert.equal(report.runs[0].provenance_verified,false);
  assert.equal(JSON.stringify(report).includes(prepared.jobs[0].input.claim),false);
});
test('missing, malformed or foreign-evidence judgments are unavailable, not insufficient', async () => {
  const {request,runs} = await demoShadowRuns();
  runs[0].rows.shift();
  runs[1].rows[1].result.evidenceIds = ['foreign'];
  const report=compareShadowRuns(request,runs);
  assert.equal(report.rows[0].judgments[0].reason,'missing_row');
  assert.equal(report.rows[0].judgments[0].verdict,null);
  assert.equal(report.rows[1].judgments[1].reason,'invalid_result');
  assert.equal(report.rows[1].disagreement,null);
});
test('hash mismatches and duplicate jobs reject the entire comparison', async () => {
  const {request,runs} = await demoShadowRuns();
  runs[0].rows[0].input_hash = '0'.repeat(64);
  assert.throws(()=>compareShadowRuns(request,runs));
  const next=await demoShadowRuns();
  next.runs[0].rows[1]=next.runs[0].rows[0];
  assert.throws(()=>compareShadowRuns(next.request,next.runs));
});
test('imported runs require matching provenance and real probability fields, without promotion to live', async () => {
  const {request,runs}=await demoShadowRuns();
  const run=runs[0];
  run.mode='imported_unverified';
  run.rows=run.rows.map(row=>({...row,result:{...row.result,provider:run.provider,
    rubricFingerprint:run.rubric_fingerprint,model:run.requested_model,
    probabilities:Object.fromEntries(['supported','contradicted','insufficient'].map(v=>[v,v===row.result.verdict?1:0])),
    confidence:1}}));
  run.rows[0].result.model='wrong-model';
  const report=compareShadowRuns(request,runs);
  assert.equal(report.rows[0].judgments[0].reason,'invalid_result');
  assert.equal(report.rows[1].judgments[0].status,'available');
  assert.equal(report.runs[0].provenance_verified,false);
  assert.equal(report.release_blocked,true);
});
