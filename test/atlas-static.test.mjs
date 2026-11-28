import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../web/atlas/index.html', import.meta.url), 'utf8');
const js = html.match(/<script>([\s\S]+)<\/script>/)[1];
const data = JSON.parse(js.match(/const bundle=(.*?);\nconst \{evidence:data,atlas\}=bundle;/s)[1]);
test('public figure atlas script parses and the corpus remains draft', () => {
  new vm.Script(js);
  assert.equal(data.evidence.figures.length, 9);
  assert.equal(data.evidence.cases.length, 27);
  assert.equal(data.evidence.sources.length, 27);
  assert.ok(data.evidence.cases.every(c => c.reviewStatus === 'draft_unreviewed'));
  assert.ok(data.evidence.cases.every(c => c.triageStatus === 'unassigned_pending_human_review'));
});
test('position and photo identifiers resolve to the corpus', () => {
  const ids = data.evidence.figures.map(f => f.id).sort();
  assert.deepEqual(Object.keys(data.atlas.photos).sort(), ids);
  assert.deepEqual(Object.keys(data.atlas.positions).sort(), data.evidence.cases.map(c => c.id).sort());
  assert.equal(Object.values(data.atlas.photos).filter(p => p.rightsStatus === 'listed_open_license').length, 8);
  assert.ok(data.evidence.cases.every(c => c.propositions.every(p => data.evidence.sources.some(s => s.id === p.sourceId))));
});
