import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry, validateRegistry } from '../src/catalog.mjs';

const copy = value => structuredClone(value);

test('source-grounded draft registry is versioned and incomplete by design', async () => {
  const r = await loadRegistry();
  assert.equal(r.registry_id, 'bfm2000-articleVI-2023');
  assert.equal(r.scope, 'confessional_alignment_only');
  assert.equal(r.claims.length, 14);
  assert.equal(r.covered_articles.length, 9);
  assert.ok(r.covered_articles.length < 18);
  for (const c of r.claims) {
    assert.equal(c.review.status, 'draft_unreviewed');
    assert.deepEqual(c.review.signoffs, []);
    assert.equal(c.source.url, 'https://bfm.sbc.net/bfm2000/');
    assert.ok(c.source.locator.startsWith('Article ' + c.article));
    assert.equal(c.source.revision, c.article === 'VI' ? '2023-06-14' : '2000');
  }
});

test('Article VI cannot silently regress to earlier wording', async () => {
  const r = copy(await loadRegistry());
  r.claims.find(c => c.article === 'VI').source.revision = '2000';
  assert.throws(() => validateRegistry(r), /revision/);
});

test('reviewed status requires two distinct human source-checking records', async () => {
  const r = copy(await loadRegistry());
  const claim = r.claims[0];
  claim.review.status = 'reviewed';
  assert.throws(() => validateRegistry(r), /two independent human signoffs/);
  claim.review.signoffs = [
    { reviewer_id: 'reviewer-a', perspective: 'Confessional scholar', reviewed_on: '2026-10-13', source_checked: true },
    { reviewer_id: 'reviewer-a', perspective: 'Second review', reviewed_on: '2026-10-13', source_checked: true },
  ];
  assert.throws(() => validateRegistry(r), /duplicate reviewer/);
  claim.review.signoffs[1].reviewer_id = 'reviewer-b';
  assert.equal(validateRegistry(r), r);
});

test('duplicate claim IDs and invalid sources fail validation', async () => {
  const r = copy(await loadRegistry());
  r.claims[1].id = r.claims[0].id;
  assert.throws(() => validateRegistry(r), /duplicate/);
  r.claims[1].id = 'BFM-I-02';
  r.claims[1].source.url = 'http://not-official.invalid';
  assert.throws(() => validateRegistry(r), /source/);
});

test('claimed article coverage cannot exceed actual coverage', async () => {
  const r = copy(await loadRegistry());
  r.covered_articles.push('XVIII');
  assert.throws(() => validateRegistry(r), /covered_articles/);
});
