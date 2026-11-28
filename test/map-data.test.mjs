import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateResearchMap } from '../src/map-data.mjs';

const fixture = JSON.parse(await readFile(new URL('../data/maps/divine-embodiment.json', import.meta.url), 'utf8'));
const copy = () => structuredClone(fixture);

test('map preserves explicit source claims and interpretive comparison as different axes', () => {
  const map = validateResearchMap(copy());
  assert.equal(map.cases[0].comparison.kind, 'interpretive');
  assert.ok(map.cases[0].propositions.every(p => p.evidenceKind === 'explicit'));
});
test('draft map cannot silently acquire human-reviewed status', () => {
  for (const change of [d => d, d => d.sources[0], d => d.cases[0], d => d.cases[0].comparison, d => d.cases[0].propositions[0]]) {
    const data = copy();
    change(data).reviewStatus = 'reviewed';
    assert.throws(() => validateResearchMap(data), /draft_unreviewed/);
  }
});
test('map rejects source laundering, unknown citations, and duplicate identities', () => {
  let data = copy(); data.sources[0].url = 'https://bfm.sbc.net.evil.example/bfm2000/';
  assert.throws(() => validateResearchMap(data), /official HTTPS/);
  data = copy(); data.cases[0].propositions[0].sourceId = 'missing';
  assert.throws(() => validateResearchMap(data), /unknown source/);
  data = copy(); data.cases[1].propositions[0].id = data.cases[0].propositions[0].id;
  assert.throws(() => validateResearchMap(data), /duplicate proposition/);
});
test('map cannot turn excerpt silence into an edition-wide not_specified label', () => {
  const data = copy(); data.cases[0].propositions[1].evidenceKind = 'not_specified';
  assert.throws(() => validateResearchMap(data), /excerpt silence/);
});
test('source metadata cannot silently authorize third-party text acquisition', () => {
  const data = copy(); data.sources[0].acquisitionPolicy = 'full_text';
  assert.throws(() => validateResearchMap(data), /metadata_only/);
});
