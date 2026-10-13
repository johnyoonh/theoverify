import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../src/catalog.mjs';
import { loadSourceManifest } from '../src/sources.mjs';
import { loadEvaluationDataset, validateEvaluationDataset, assertPublishableGold } from '../src/evaluation/dataset.mjs';

const registry = await loadRegistry();
const manifest = await loadSourceManifest();
const fixture = await loadEvaluationDataset(
  new URL('../fixtures/evaluation-schema-only.json', import.meta.url), registry, manifest
);
const copy = x => structuredClone(x);

test('five synthetic records cover four independent evaluation tasks, without pretending to be gold', () => {
  assert.equal(fixture.examples.length,5);
  assert.deepEqual(new Set(fixture.examples.map(x=>x.task)),new Set([
    'user_stance','source_fidelity','source_scope','confessional_alignment',
  ]));
  assert.equal(fixture.kind, 'schema_fixture');
  assert.ok(fixture.examples.every(x=>x.provenance==='synthetic_unreviewed'));
});

test('cannot report gold metrics from a synthetic fixture', () => {
  assert.throws(()=>assertPublishableGold(fixture,registry,manifest),/cannot be scored/);
});

test('task-specific label types cannot be mixed across four task axes', () => {
  const r=copy(fixture);
  r.examples[0].expected_label='supported';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/label incompatible/);
});

test('unknown doctrinal proposition and wrong edition are rejected', () => {
  const r=copy(fixture);
  r.examples[0].claim_id='BFM-XXX-99';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/unknown doctrinal/);
  const v=copy(fixture);
  v.examples[2].source_revision='2000';
  assert.throws(()=>validateEvaluationDataset(v,registry,manifest),/wrong source edition/);
});

test('paraphrases cannot appear in two different splits', () => {
  const r=copy(fixture);
  r.examples[1].paraphrase_family=r.examples[0].paraphrase_family;
  r.examples[1].split='locked_test';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/paraphrase_family leaks/);
});

test('distinct paraphrase families within one split are allowed', () => {
  const r=copy(fixture);
  r.examples[1].paraphrase_family=r.examples[0].paraphrase_family;
  assert.equal(validateEvaluationDataset(r,registry,manifest),r);
});

test('unseen topic cannot appear anywhere in development, validation or locked test', () => {
  const r=copy(fixture);
  r.examples[0].split='unseen_topic';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/unseen_topic leaked/);
});

test('true topic holdout with no family collision is allowed in a synthetic schema fixture', () => {
  const r=copy(fixture);
  r.examples[3].split='unseen_topic';
  assert.equal(validateEvaluationDataset(r,registry,manifest),r);
});

test('duplicate example IDs fail', () => {
  const r=copy(fixture);
  r.examples[1].id=r.examples[0].id;
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/duplicate or invalid id/);
});

test('foreign reference or historical edition cannot masquerade as the canonical current source', () => {
  const r=copy(fixture);
  r.examples[0].source_id='nonlinearfruit-creeds-json';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/canonical source_id/);
  const v=copy(fixture);
  v.registry_id='bfm2000-unamended';
  assert.throws(()=>validateEvaluationDataset(v,registry,manifest),/registry\/edition/);
});

test('a fixture can never claim expert adjudication', () => {
  const r=copy(fixture);
  r.examples[0].review.status='adjudicated';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/fixture may not claim/);
});

test('a synthetic set cannot be relabeled as gold without independent theological review', () => {
  const r=copy(fixture);
  r.kind='expert_gold';
  r.examples.forEach(x=>{x.provenance='expert_adjudicated';x.review.status='adjudicated';});
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/unreviewed confession claim/);
});

test('an invalid input language or empty text is rejected', () => {
  const r=copy(fixture);
  r.examples[0].language='not valid!';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/language/);
  const v=copy(fixture);
  v.examples[0].input_text='  ';
  assert.throws(()=>validateEvaluationDataset(v,registry,manifest),/input_text/);
});

test('not_specified cannot be labeled without expert-reviewed complete document scope', () => {
  const r=copy(fixture);
  r.examples[3].expected_label='not_specified';
  assert.throws(()=>validateEvaluationDataset(r,registry,manifest),/not_specified requires/);
});
