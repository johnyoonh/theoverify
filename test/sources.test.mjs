import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../src/catalog.mjs';
import { loadSourceManifest, validateSourceManifest, validateClaimSources } from '../src/sources.mjs';

const manifest = await loadSourceManifest();
const registry = await loadRegistry();
const clone = x => structuredClone(x);

test('official canonical BF&M edition is unique and claims cite it', () => {
  assert.equal(validateClaimSources(registry, manifest), true);
  assert.equal(manifest.sources.filter(s => s.claim_reference).length, 1);
  assert.equal(manifest.sources.length, 15);
});

test('all sources are metadata-only and third-party text is not approved for ingestion', () => {
  for (const source of manifest.sources) {
    assert.equal(source.acquisition, 'metadata_only');
    assert.notEqual(source.rights.redistribution, 'approved');
    assert.ok(source.verified_on);
  }
});

test('malicious or unstable upstream URL is rejected', () => {
  for (const url of ['http://example.com', 'https://user:pass@example.com',
    'javascript:alert(1)', 'https://example.com/#fragment']) {
    const bad = clone(manifest);
    bad.sources[2].url = url;
    assert.throws(() => validateSourceManifest(bad), /URL/);
  }
});

test('unversioned GitHub acquisition candidate fails', () => {
  const bad = clone(manifest);
  delete bad.sources.find(s => s.id === 'stanford-contract-nli').git_commit_sha;
  assert.throws(() => validateSourceManifest(bad), /immutable/);
});

test('copying text without rights clearance fails', () => {
  const bad = clone(manifest);
  bad.sources[0].acquisition = 'vendored_full_text';
  assert.throws(() => validateSourceManifest(bad), /metadata-only/);
});

test('foreign or historical source cannot become normative BF&M source', () => {
  const bad = clone(registry);
  bad.claims[0].source.source_id = 'sbc-bfm-comparison';
  assert.throws(() => validateClaimSources(bad, manifest), /canonical/);
});

test('upstream content/code licenses cannot be silently replaced with approval', () => {
  const bad = clone(manifest);
  bad.sources.find(s => s.id === 'aajaces-cadre').rights.redistribution = 'approved';
  assert.throws(() => validateSourceManifest(bad), /redistribution/);
});

test('missing edition or duplicate metadata ID fails', () => {
  const bad = clone(manifest);
  bad.sources[1].id = bad.sources[0].id;
  assert.throws(() => validateSourceManifest(bad), /duplicate id/);
  const another = clone(manifest);
  another.sources[0].edition_id = 'bfm2000-unamended';
  assert.throws(() => validateSourceManifest(another), /edition mismatch/);
});

test('BF&M version drift in claim references is rejected', () => {
  const bad = clone(registry);
  bad.claims.find(c => c.article === 'VI').source.revision = '2000';
  assert.throws(() => validateClaimSources(bad, manifest), /revision/);
});
