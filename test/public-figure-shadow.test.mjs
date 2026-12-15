import test from 'node:test';
import assert from 'node:assert/strict';
import { runShadow } from '../src/evaluation/public-figure-shadow.mjs';
import { hashText,atlasFingerprint } from '../src/reviewed-evidence.mjs';
import { syntheticAtlas } from './helpers/synthetic-atlas.mjs';
function fixture(){
  const atlas=syntheticAtlas(),p=atlas.cases[0].propositions[0],text='Synthetic excerpt, not a real person.';
  const row={id:'example-row',caseId:'example-case',propositionId:p.id,sourceId:p.sourceId,
    sourceEdition:'Synthetic edition 1',propositionLocator:p.locator,propositionSha256:hashText(p.text),
    task:'source_fidelity',spans:[{id:'span-a',sourceId:p.sourceId,sourceEdition:'Synthetic edition 1',
      locator:'Section 1',text,sha256:hashText(text),rightsStatus:'synthetic',rightsReference:'synthetic fixture'}]};
  return {atlas,dataset:{schemaVersion:'theoverify-shadow-v1',kind:'synthetic_fixture',sourceVersion:atlas.sourceVersion,
    atlasSha256:atlasFingerprint(atlas),rows:[row]}};
}
const engine=(id,verify,task='source_fidelity')=>({id,task,kind:'mock',configFingerprint:'a'.repeat(64),verify});
const yes={verdict:'supported',probabilities:{supported:.9,contradicted:.05,insufficient:.05},evidenceIds:['span-a']};
test('plan never invokes engines',async()=>{
  const r=await runShadow({...fixture(),engines:[engine('mock-a',()=>assert.fail('executed'))]});
  assert.equal(r.rows[0].results[0].status,'not_run');
  assert.equal(r.publicationEligible,false);
});
test('agreement is still draft; no source text or speaker context in results',async()=>{
  const r=await runShadow({...fixture(),mode:'mock',engines:[engine('mock-a',async()=>yes),engine('mock-b',async()=>yes)]});
  assert.equal(r.rows[0].route,'human_review');assert.equal(r.metricsEligible,false);
  assert.equal(r.rows[0].results[0].verdict,'supported');
  assert.ok(!JSON.stringify(r).includes('Synthetic excerpt'));
});
test('errors and fake citations do not become insufficiency',async()=>{
  const r=await runShadow({...fixture(),mode:'mock',engines:[
    engine('mock-a',async()=>{throw Error('private source');}),engine('mock-b',async()=>({...yes,evidenceIds:['fake']}))]});
  assert.ok(r.rows[0].results.every(x=>x.status==='provider_error'));
  assert.ok(!JSON.stringify(r).includes('private source'));
});
test('swapped source, unapproved rights and changed passage are rejected before any provider call',async()=>{
  for(const mutate of [s=>s.sourceId='wrong',s=>s.rightsStatus='unknown',s=>s.text+='changed']){
    const f=fixture();mutate(f.dataset.rows[0].spans[0]);
    await assert.rejects(runShadow({...f,mode:'mock',engines:[engine('mock-a',()=>assert.fail('called'))]}));
  }
});
test('speaker attribution has separate labels, requires context, and never calls fidelity provider',async()=>{
  const f=fixture(),row=f.dataset.rows[0];row.task='speaker_attribution';
  await assert.rejects(runShadow(f),/context/);
  row.speaker='Example Author';row.contextSpanIds=['span-a'];
  const r=await runShadow({...f,mode:'mock',engines:[engine('mock-a',()=>assert.fail('wrong task')),
    engine('mock-b',async input=>{assert.equal(input.speaker,row.speaker);return {verdict:'reports',
      probabilities:{endorses:.1,rejects:.1,reports:.7,unclear:.1},evidenceIds:['span-a']};},'speaker_attribution')]});
  assert.equal(r.rows[0].results[0].verdict,'reports');
  assert.ok(r.rows[0].reasons.includes('discourse_attribution_review'));
});

test('reasoning is explicitly budgeted, can return no distribution, and cannot publish',async()=>{
  const f=fixture();
  const reason={...engine('reason-a',async()=>({verdict:'supported',probabilities:null,evidenceIds:['span-a']})),tier:'reasoning'};
  const disagreement=engine('mock-b',async()=>({verdict:'insufficient',probabilities:{supported:.1,contradicted:.1,insufficient:.8},evidenceIds:[]}));
  let r=await runShadow({...f,mode:'mock',engines:[engine('mock-a',async()=>yes),disagreement,reason]});
  assert.equal(r.rows[0].results[2].status,'budget_exhausted');
  r=await runShadow({...f,mode:'mock',maxReasoningCalls:1,engines:[engine('mock-a',async()=>yes),disagreement,reason]});
  assert.equal(r.reasoningCalls,1);assert.equal(r.rows[0].results[2].confidenceBasis,'not_reported');
  assert.equal(r.rows[0].results[2].probabilities,null);assert.equal(r.publicationEligible,false);
  r=await runShadow({...f,mode:'mock',maxReasoningCalls:1,engines:[engine('mock-a',async()=>yes),engine('mock-b',async()=>yes),reason]});
  assert.equal(r.reasoningCalls,0);assert.equal(r.rows[0].results[2].status,'not_needed');
});
test('speaker context must be one of the source-checked spans',async()=>{
 const f=fixture(),row=f.dataset.rows[0];row.task='speaker_attribution';row.speaker='Example Author';row.contextSpanIds=['unverified'];
 await assert.rejects(runShadow(f),/context/);
});

test('Decider low answer mass routes to reasoning; engines cannot mutate another engine input',async()=>{
 const f=fixture();
 const low={...yes,provider:'anyjev-decider',raw:{level:'L0',gatewayFingerprint:'b'.repeat(64),
   diagnostics:{answer_mass:.001,permutations:3,prior_method:'content_free',order_flip_raw:.3,order_flip_l0:0}}};
 const r=await runShadow({...f,mode:'mock',maxReasoningCalls:1,engines:[
   engine('mock-a',async input=>{input.evidence[0].text='changed';return low;}),
   engine('mock-b',async input=>{assert.equal(input.evidence[0].text,'Synthetic excerpt, not a real person.');return yes;}),
   {...engine('reason-a',async()=>({...yes,probabilities:null})),tier:'reasoning'}]});
 assert.equal(r.reasoningCalls,1);assert.ok(r.rows[0].reasons.includes('low_answer_mass'));
 assert.equal(r.rows[0].results[0].diagnostics.answerMass,.001);
 assert.equal(r.rows[0].results[1].status,'ok');
});
