import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasFingerprint,hashText,validateReviewedArtifact,publicReviewedFindings } from '../src/reviewed-evidence.mjs';
import { syntheticAtlas } from './helpers/synthetic-atlas.mjs';
function fixture() {
  const atlas=syntheticAtlas(),p=atlas.cases[0].propositions[0];
  const record={caseId:'example-case',propositionId:p.id,sourceId:p.sourceId,sourceEdition:'Synthetic edition 1',
    propositionLocator:p.locator,propositionSha256:hashText(p.text),spanLocator:'Section 1 paragraph 2',
    spanSha256:hashText('synthetic source text'),task:'source_fidelity',finding:'supported',reviewStatus:'reviewed',
    reviewers:['reviewer-a','reviewer-b'].map(id=>({id,qualification:'Synthetic fixture only',reviewedOn:'2026-11-28',sourceChecked:true,finding:'supported'})),
    adjudication:{status:'resolved',reviewedOn:'2026-11-28',editorId:'editor-a'}};
  return {atlas,artifact:{schemaVersion:'theoverify-reviewed-evidence-v1',sourceVersion:atlas.sourceVersion,
    atlasSha256:atlasFingerprint(atlas),records:[record]}};
}
test('fixture gate projects only public evidence metadata; no reviewer names, model scores or passages',()=>{
  const {atlas,artifact}=fixture();
  const result=publicReviewedFindings(artifact,atlas);
  assert.equal(result[0].reviewerCount,2);
  assert.equal(result[0].task,'source_fidelity');
  assert.ok(!JSON.stringify(result).includes('reviewer-a'));
  assert.ok(!JSON.stringify(result).includes('Synthetic fixture only'));
});
test('rejects stale, swapped, unsupported, draft, malformed and self-duplicated review records',()=>{
  const mutations=[
    a=>a.atlasSha256='0'.repeat(64),
    a=>a.records[0].sourceId='wrong-source',
    a=>a.records[0].sourceEdition='old',
    a=>a.records[0].reviewStatus='draft_unreviewed',
    a=>a.records[0].finding='contradicted',
    a=>a.records[0].reviewers[1].id='reviewer-a',
    a=>a.records[0].reviewers[0].sourceChecked=false,
    a=>a.records[0].reviewers[0].reviewedOn='2026-02-30',
    a=>a.records[0].probabilities={supported:1},
    a=>a.records.push(a.records[0]),
  ];
  for(const mutate of mutations){const {atlas,artifact}=fixture();mutate(artifact);assert.throws(()=>validateReviewedArtifact(artifact,atlas));}
});
test('speaker attribution is independent and limited to individual primary-source authorship',()=>{
  const {atlas,artifact}=fixture(),r=artifact.records[0];
  r.task='speaker_attribution';r.finding='endorses';
  r.reviewers.forEach(x=>x.finding='endorses');
  assert.equal(publicReviewedFindings(artifact,atlas)[0].task,'speaker_attribution');
  atlas.sources[0].attribution='joint_confession';artifact.atlasSha256=atlasFingerprint(atlas);
  assert.throws(()=>validateReviewedArtifact(artifact,atlas),/attribution/);
});
test('source text or edition changes invalidate the prior review',()=>{
  const {atlas,artifact}=fixture();
  atlas.cases[0].propositions[0].text='Changed text';
  assert.throws(()=>validateReviewedArtifact(artifact,atlas),/fingerprint/);
  artifact.atlasSha256=atlasFingerprint(atlas);
  assert.throws(()=>validateReviewedArtifact(artifact,atlas),/stale/);
});
