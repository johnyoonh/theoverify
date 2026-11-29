import test from 'node:test';
import assert from 'node:assert/strict';
import { runMatchedAudit,deciderRuntimeFingerprint } from '../src/evaluation/matched-atlas-audit.mjs';
import { syntheticAtlas } from './helpers/synthetic-atlas.mjs';
import { atlasFingerprint,hashText } from '../src/reviewed-evidence.mjs';
const H='a'.repeat(64),G='b'.repeat(64),R='c'.repeat(64),O=['supported','contradicted','insufficient'];
function fixture(){
 const atlas=syntheticAtlas(),p=atlas.cases[0].propositions[0],s=atlas.sources[0];
 s.url='https://example.org/source';
 const spans=['first','second'].map((text,i)=>({id:'span-'+i,sourceId:s.id,sourceEdition:s.edition,locator:'Section '+i,
   text,sha256:hashText(text),rightsStatus:'synthetic',rightsReference:'fixture'}));
 const row={id:'prepared-a',caseId:atlas.cases[0].id,propositionId:p.id,sourceId:s.id,sourceEdition:s.edition,
   propositionLocator:p.locator,propositionSha256:hashText(p.text),task:'source_fidelity',spans};
 const manifest={schemaVersion:'theoverify-matched-audit-v1',atlasSha256:atlasFingerprint(atlas),
   caseIds:[row.caseId],maxReasoningCalls:0,profiles:[]};
 const dataset={schemaVersion:'theoverify-shadow-v1',kind:'synthetic_fixture',sourceVersion:atlas.sourceVersion,
   atlasSha256:manifest.atlasSha256,rows:[row]};
 return {atlas,manifest,dataset};
}
function profile(id,prior='content_free',optionOrder=O){
 return {id,task:'source_fidelity',family:'anyjev-decider',modelFingerprint:H,configFingerprint:hashText(id),
   rubricFingerprint:R,gatewayFingerprint:G,runtimeFingerprint:deciderRuntimeFingerprint({modelSha256:H}),level:'L0',prior,optionOrder};
}
const uid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
function engine(p,answer='supported',drift=false){
 return {id:p.id,task:p.task,configFingerprint:p.configFingerprint,kind:'mock',
  async verify(input){
   const probs=answer==='supported'?{supported:.8,contradicted:.1,insufficient:.1}:{supported:.1,contradicted:.1,insufficient:.8};
   const diagnostics={answer_mass:.01,permutations:3,prior_method:p.prior,prior_strength:p.prior==='none'?0:1,order_flip_raw:.5,order_flip_l0:0};
   const aggregateDecision={decisionId:uid(1),inputSha256:H};
   return {claim:input.claim,provider:'anyjev-decider',rubricFingerprint:R,verdict:answer,probabilities:probs,
     evidenceIds:answer==='supported'?input.evidence.map(e=>e.id):[],
     raw:{decisionIdentityVerified:!drift,decisionIdentityMode:'request-echo-v2',configuredCheckpoint:H,config:{modelSha256:H},
       gatewayFingerprint:G,level:'L0',optionOrder:p.optionOrder,diagnostics,aggregateDecision,
       passageDecisions:input.evidence.map((e,i)=>({evidenceId:e.id,decisionId:input.evidence.length===1?uid(1):uid(i+2),
         inputSha256:H,verdict:answer,probabilities:probs,diagnostics}))}};
  }};
}
test('metadata-only plan blocks absent passage and personal attribution; never calls engines',async()=>{
 const f=fixture(),r=await runMatchedAudit({atlas:f.atlas,manifest:f.manifest});
 assert.equal(r.rows.length,0);assert.equal(r.blocked.length,2);
 assert.deepEqual(r.reviewQueue.map(x=>x.reasons[0]),['missing_authorized_passage','missing_authorized_context']);
 assert.equal(r.publicationEligible,false);
});
test('same evidence in matched profiles; aggregate separate; missing attribution remains blocked',async()=>{
 const f=fixture(),a=profile('l0-a'),b=profile('l0-b','none'),c=profile('l0-c','content_free',[...O].reverse());
 f.manifest.profiles=[a,b,c];
 const r=await runMatchedAudit({...f,mode:'mock',engines:[engine(a),engine(b,'insufficient'),engine(c)]});
 assert.equal(r.rows.length,3);assert.equal(r.rows.filter(x=>x.scope==='single_passage').length,2);
 assert.equal(r.blocked.length,1);assert.ok(r.rows.every(x=>x.results.every(y=>y.status==='ok')));
 const prior=r.comparisons.find(x=>x.kind==='prior_mode'&&x.scope==='single_passage');
 assert.equal(prior.matched,2);assert.equal(prior.disagreements,2);
 assert.equal(r.comparisons.find(x=>x.kind==='between_order'&&x.scope==='single_passage').disagreements,0);
 assert.equal(r.rotationDiagnostics[0].fractionWithRawFlip,1);
 assert.equal(r.rows[0].results[0].decisionIdentity.passages[0].evidenceId,'span-0');
 assert.ok(r.reviewQueue.some(x=>x.reasons.includes('raw_order_instability')));
 assert.ok(!JSON.stringify(r).includes('"text":"first"'));
 assert.equal(r.accuracyEligible,false);
});
test('profile drift and forged citation fail loudly and preserve denominators',async()=>{
 const f=fixture(),a=profile('l0-a'),b=profile('l0-b','none');f.manifest.profiles=[a,b];
 let r=await runMatchedAudit({...f,mode:'mock',engines:[engine(a),engine(b,'supported',true)]});
 assert.equal(r.comparisons[0].matched,0);assert.equal(r.comparisons[0].providerErrorPairs,2);
 assert.equal(r.comparisons[0].rate,null);
 const bad=engine(b);const orig=bad.verify;bad.verify=async input=>{const x=await orig(input);x.raw.passageDecisions[0].evidenceId='forged';return x;};
 r=await runMatchedAudit({...f,mode:'mock',engines:[engine(a),bad]});
 assert.ok(r.rows.every(x=>x.results[1].status==='provider_error'));
});
test('rejects stale atlas, conflicting profiles and unverified source before execution',async()=>{
 const f=fixture(),a=profile('l0-a');f.manifest.profiles=[a];
 await assert.rejects(runMatchedAudit({...f,mode:'mock',engines:[{...engine(a),configFingerprint:G}]}),/match profile/);
 f.dataset.rows[0].spans[0].text='modified';
 await assert.rejects(runMatchedAudit({...f,mode:'mock',engines:[engine(a)]}),/checksum/);
 f.manifest.atlasSha256=G;await assert.rejects(runMatchedAudit(f),/manifest/);
});

test('different runtime configurations are not labeled an isolated prior contrast',async()=>{
 const f=fixture(),a=profile('l0-a'),b={...profile('l0-b','none'),runtimeFingerprint:deciderRuntimeFingerprint({modelSha256:H,context:8192})};
 f.manifest.profiles=[a,b];
 const other=engine(b),original=other.verify;other.verify=async input=>{const r=await original(input);r.raw.config.context=8192;return r;};
 const result=await runMatchedAudit({...f,mode:'mock',engines:[engine(a),other]});
 assert.equal(result.comparisons.length,0);assert.equal(result.unmatchedProfiles.length,1);
 assert.ok(result.rows.every(r=>r.results.every(x=>x.status==='ok')));
});
