import test from 'node:test';
import assert from 'node:assert/strict';
import {clopperPearsonUpper,evaluateLocked,fingerprintJSON} from '../src/evaluation/locked-calibration.mjs';
import {auditInputFingerprint} from '../src/evaluation/matched-atlas-audit.mjs';
const H='a'.repeat(64),M='b'.repeat(64),C='c'.repeat(64),R='d'.repeat(64);
// Fabricated metadata inside tests only, exercising schema/math; never research gold or accuracy evidence.
function fixture({negatives=100,errors=0,task='source_fidelity',frame='challenge',missing=0}={}){
 const pos=task==='source_fidelity'?'supported':'endorses',neg=task==='source_fidelity'?'contradicted':'rejects';
 const other=task==='source_fidelity'?['insufficient']:['reports','unclear'];
 const examples=[];
 function add(split,i,label){
  const key=split+'-'+i,spans=[{id:'span-a',sha256:H,locator:'synthetic test',rightsStatus:'public_domain',rightsReference:'unit-test placeholder only'}];
  const row={rowId:'row-'+key,task,split,samplingFrame:frame,independentUnitId:'unit-'+key,
    sourceFamily:'source-'+key,propositionFamily:'prop-'+key,paraphraseFamily:'para-'+key,language:'en',
    caseId:'case-'+key,propositionId:'prop-'+key,sourceId:'src-'+key,sourceEdition:'test',
    propositionSha256:H,spans,...(task==='speaker_attribution'?{contextSpanIds:['span-a']}:{}),
    provenance:'expert_adjudicated',expectedLabel:label,
    review:{status:'adjudicated',adjudicatorId:'editor-test',adjudicatedOn:'2026-11-28',rationale:'test fixture',
      reviewers:['reviewer-a','reviewer-b'].map(id=>({id,qualification:'test fixture',reviewedOn:'2026-11-27',sourceChecked:true,label}))}};
  row.inputFingerprint=auditInputFingerprint(row);examples.push(row);
 }
 for(let i=0;i<50;i++)add('development',i,neg);
 for(let i=0;i<negatives;i++)add('locked_test',i,neg);
 add('locked_test',negatives,pos);
 const gold={schemaVersion:'theoverify-locked-gold-v1',kind:'expert_gold',corpusFingerprint:H,examples};
 const protocol={schemaVersion:'theoverify-locked-protocol-v1',goldFingerprint:fingerprintJSON(gold),corpusFingerprint:H,
   frozenOn:'2026-11-29',tasks:{[task]:{engineId:'engine-test',modelFingerprint:M,configFingerprint:C,rubricFingerprint:R,
     minProbability:.7,minMargin:.1,minCoverage:.5,minSupportedAcceptance:.5,requireEvidenceIds:true,
     targetFalseAcceptanceRate:.05,confidence:.95,minDevelopmentNegatives:50,minLockedNegatives:100}}};
 const records=examples.filter(r=>r.split==='locked_test').slice(missing).map((r,i)=>{
  const verdict=r.expectedLabel===pos||i<errors?pos:neg;
  return {rowId:r.rowId,task,inputFingerprint:r.inputFingerprint,engineId:'engine-test',modelFingerprint:M,
   configFingerprint:C,rubricFingerprint:R,status:'ok',verdict,
   probabilities:Object.fromEntries([pos,neg,...other].map(k=>[k,k===verdict?.9:.1/(other.length+1)])),evidenceIds:['span-a']};
 });
 const expectedProtocolFingerprint=fingerprintJSON(protocol);
 return {gold,protocol,expectedProtocolFingerprint,predictions:{schemaVersion:'theoverify-locked-predictions-v1',
   protocolFingerprint:expectedProtocolFingerprint,corpusFingerprint:H,records}};
}
function refreeze(f){
 f.protocol.goldFingerprint=fingerprintJSON(f.gold);f.expectedProtocolFingerprint=fingerprintJSON(f.protocol);
 f.predictions.protocolFingerprint=f.expectedProtocolFingerprint;
}
const result=f=>evaluateLocked(f).groups.find(x=>x.samplingFrame==='challenge');
test('exact one-sided bounds including empty sample and boundary cases',()=>{
 assert.equal(clopperPearsonUpper(0,0),null);assert.equal(clopperPearsonUpper(1,1),1);
 assert.ok(Math.abs(clopperPearsonUpper(0,50)-.05815508)<1e-7);
 assert.ok(clopperPearsonUpper(0,59)<.05);assert.ok(clopperPearsonUpper(0,58)>.05);
 assert.ok(clopperPearsonUpper(1,100)<.05);assert.ok(clopperPearsonUpper(2,100)>.05);
 assert.throws(()=>clopperPearsonUpper(2,1));
});
test('task-specific locked FAR denominator and selective risk remain separate',()=>{
 for(const task of ['source_fidelity','speaker_attribution']){
  const r=result(fixture({task,errors:1}));
  assert.equal(r.trueNegatives,100);assert.equal(r.falseAcceptances,1);assert.equal(r.observedFalseAcceptanceRate,.01);
  assert.equal(r.positiveAcceptedSetError,.5);assert.equal(r.meetsPredeclaredStatisticalGate,true);
  assert.equal(r.languages[0].meetsPredeclaredStatisticalGate,false);
 }
 assert.equal(result(fixture({errors:2})).meetsPredeclaredStatisticalGate,false);
 assert.equal(result(fixture({negatives:59})).meetsPredeclaredStatisticalGate,false);
});
test('missing and failed predictions never disappear from denominators; unscored is not confidence',()=>{
 const f=fixture({missing:1});
 const p=f.predictions.records[0];delete p.verdict;delete p.probabilities;delete p.evidenceIds;p.status='provider_error';
 f.predictions.records[1].probabilities=null;
 const r=result(f);assert.equal(r.trueNegatives,100);assert.equal(r.unresolvedNegatives,2);
 assert.equal(r.routes.missing,1);assert.equal(r.routes.provider_error,1);assert.equal(r.routes.unscored,1);
 assert.equal(r.worstCaseFalseAcceptanceRate,.02);assert.equal(r.meetsPredeclaredStatisticalGate,false);
});
test('all abstentions cannot satisfy statistical gate; report undefined selective risk',()=>{
 const f=fixture();f.predictions.records.forEach(p=>p.probabilities=null);
 const r=result(f);assert.equal(r.coverage,0);assert.equal(r.selectiveRisk,null);
 assert.ok(r.blockers.includes('insufficient_coverage'));
});
test('reject synthetic fixtures, family leakage, repeated units, absent reviewers and changed frozen protocol',()=>{
 const edits=[
  f=>f.gold.kind='synthetic_fixture',
  f=>f.gold.examples[50].sourceFamily=f.gold.examples[0].sourceFamily,
  f=>f.gold.examples[51].independentUnitId=f.gold.examples[50].independentUnitId,
  f=>f.gold.examples[50].review.reviewers[1].id='reviewer-a',
 ];
 for(const edit of edits){const f=fixture();edit(f);refreeze(f);assert.throws(()=>evaluateLocked(f));}
 const f=fixture();f.protocol.tasks.source_fidelity.minProbability=.99;assert.throws(()=>evaluateLocked(f),/frozen protocol/);
});
test('reject duplicate, development, mismatched input and malformed prediction distribution',()=>{
 for(const edit of [
  f=>f.predictions.records.push(f.predictions.records[0]),
  f=>f.predictions.records[0].rowId=f.gold.examples[0].rowId,
  f=>f.predictions.records[0].inputFingerprint=R,
  f=>f.predictions.records[0].configFingerprint=R,
  f=>f.predictions.records[0].probabilities={supported:2,contradicted:0,insufficient:0},
  f=>f.predictions.records[0].evidenceIds=['other-span'],
 ]){const f=fixture();edit(f);assert.throws(()=>evaluateLocked(f));}
});
