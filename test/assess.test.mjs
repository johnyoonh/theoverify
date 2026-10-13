import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadRegistry } from '../src/catalog.mjs';
import { assessExplicitResponses as assess } from '../src/assess.mjs';

const registry = await loadRegistry();
const input = answers => ({ registry_id: registry.registry_id, answers });
const response = (claim_id, stance) => ({ claim_id, stance });

test('four categorical outcomes with provenance, no membership or score', () => {
  const result = assess(registry, input([
    response('BFM-I-01', 'affirm'), response('BFM-VII-01', 'deny'),
    response('BFM-VI-01', 'unsure'), response('BFM-X-01', 'skip'),
  ]));
  assert.equal(result.counts.aligned, 1);
  assert.equal(result.counts.conflicts, 1);
  assert.equal(result.counts.uncertain, 1);
  assert.equal(result.counts.not_assessed, registry.claims.length - 3);
  assert.equal(result.denominational_similarity_score, null);
  assert.equal(result.determines_church_membership, false);
  assert.equal(result.church_affiliation, 'not_evaluated');
  assert.equal(result.findings.find(f => f.claim_id === 'BFM-VI-01').source.revision, '2023-06-14');
  assert.equal(result.findings[0].source_review_status, 'draft_unreviewed');
});

test('unanswered claims never imply agreement', () => {
  const result = assess(registry, input([]));
  assert.equal(result.counts.aligned, 0);
  assert.equal(result.counts.not_assessed, registry.claims.length);
});

test('reordering user answers cannot change results', () => {
  const a = response('BFM-I-01','affirm'), b = response('BFM-VII-01','deny');
  assert.deepEqual(assess(registry,input([a,b])), assess(registry,input([b,a])));
});

test('changing one answer leaves unrelated claims unchanged', () => {
  const a = assess(registry,input([response('BFM-I-01','affirm')]));
  const b = assess(registry,input([response('BFM-I-01','affirm'),response('BFM-X-01','deny')]));
  for (const prior of a.findings) {
    if (prior.claim_id !== 'BFM-X-01') assert.deepEqual(prior,b.findings.find(x=>x.claim_id===prior.claim_id));
  }
});

test('invalid, duplicate, unknown and free-text inputs are rejected', () => {
  assert.throws(()=>assess(registry,input([response('BFM-I-01','affirm'),response('BFM-I-01','deny')])),/duplicate/);
  assert.throws(()=>assess(registry,input([response('BFM-UNKNOWN-01','affirm')])),/unknown/);
  assert.throws(()=>assess(registry,input([response('BFM-I-01','I sort of believe')])),/stance/);
  assert.throws(()=>assess(registry,{registry_id:registry.registry_id,answers:'yes'}),/array/);
});

test('a different confession revision is not silently interchangeable', () => {
  assert.throws(()=>assess(registry,{registry_id:'bfm2000-unamended',answers:[]}),/registry_id mismatch/);
});

test('synthetic sample stays research-only', async () => {
  const sample = JSON.parse(await readFile(new URL('../fixtures/example-answers.json',import.meta.url),'utf8'));
  const result = assess(registry,sample);
  assert.equal(result.mode,'explicit_responses_only');
  assert.equal(result.status,'research_prototype_unreviewed');
  assert.equal(result.findings.length,14);
});
