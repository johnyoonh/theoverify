import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRegistry } from '../src/catalog.mjs';
import { hash } from '../src/translation-fidelity/contract.mjs';
import { createPasteReport, createPasteLiveSession } from '../src/paste-verification/index.mjs';
import { portablePasteHtml } from '../src/paste-verification/report.mjs';
import { registryFingerprint, approvedPassage, scopeGate } from '../src/paste-verification/source.mjs';

const claimId = 'BFM-I-01';
const revision = '2000';
const select = (proposition, segment_id='segment-0001') => ({
  segment_id, claim_id:claimId, revision, ...(proposition === undefined ? {} : {proposition})
});
const syntheticText = 'Participant: I affirm that Scripture is divinely inspired by God.';
const fake = verdict => ({ async verify(input) {
  return {claim:input.claim,verdict,evidenceIds:verdict==='insufficient'?[]:input.evidence.map(e=>e.id)};
} });
const signoffs = ['synthetic-test-A','synthetic-test-B'].map(reviewer_id=>({
  reviewer_id,perspective:'synthetic fixture only; not a human review',reviewed_on:'2026-01-01',source_checked:true
}));

// Synthetic NON-GOLD structural fixtures, not authentic source text/signoffs.
async function reviewedFixture() {
  const registry = structuredClone(await loadRegistry());
  const claim = registry.claims.find(c=>c.id===claimId);
  claim.review = {status:'reviewed',signoffs:structuredClone(signoffs)};
  const document = 'SYNTHETIC NON-GOLD\n'+claim.proposition;
  const start = document.indexOf(claim.proposition);
  const bundle = {edition_id:registry.registry_id,source_id:claim.source.source_id,url:claim.source.url,
    registry_fingerprint:registryFingerprint(registry),document,document_sha256:hash(document),
    license:'synthetic non-gold test fixture',approval:{edition_verified:true,file_license_reviewed:true,
      contamination_reviewed:true,local_analysis_cleared:true,display_cleared:true,remote_cleared:false,
      signoffs:structuredClone(signoffs)},
    passages:[{claim_id:claimId,revision,locator:claim.source.locator,passage_id:'synthetic-passage',
      start,end:document.length,sha256:hash(claim.proposition)}],scope:[{
      claim_id:claimId,candidate_sha256:hash(claim.proposition.replace(/\.$/,'')),
      edition_id:registry.registry_id,registry_fingerprint:registryFingerprint(registry),
      document_sha256:hash(document),revision,boundary_passage_id:'synthetic-passage',
      decision:'addressed',status:'reviewed',complete_edition_review:true,
      covered_articles:['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII'],
      rationale:'Synthetic structural scope fixture; not actual BF&M review.',signoffs:structuredClone(signoffs)
    }]};
  return {registry,claim,bundle};
}

test('default is offline, explicit mapping, draft source cannot yield agreement',async()=>{
  const report = await createPasteReport({text:syntheticText,selections:[select()]});
  const row = report.claims[0];
  assert.equal(report.mode,'offline_fixture');
  assert.equal(report.execution.attempts,0);
  assert.equal(row.attribution.verdict,'supported');
  assert.equal(row.source_fidelity.verdict,null);
  assert.equal(row.confession_citation.review_status,'draft_unreviewed');
  assert.equal(row.scope.decision,'undecidable');
  assert.equal(row.outcome,'uncertain');
  assert.equal(row.belief_owner_confirmed,false);
  assert.equal(row.paste_citation.text,syntheticText.slice(row.paste_citation.start,row.paste_citation.end));
  assert.equal((await createPasteReport({text:syntheticText})).claims[0].outcome,'not_assessed');
});

test('questions, quotations, hypotheticals, AI, embedded reports and mixed claims cannot be promoted',async()=>{
  for(const text of ['Participant: Is Scripture inspired?', 'Participant: "I affirm that Scripture is inspired."',
    'Participant: If Scripture is inspired, I believe it.', 'Assistant: I affirm that Scripture is inspired.',
    'Participant: I believe that "Scripture is inspired".','Participant: I affirm that Scripture is inspired and infallible.',
    'Participant: I affirm that she is inspired.','Participant: I affirm that Scripture is inspired?',
    'Participant: I believe that Scripture is inspired if the premise holds.']){
    let calls=0;
    const report=await createPasteReport({text,selections:[select()]},{fixtureVerifier:{async verify(i){
      calls++; return fake('supported').verify(i);
    }}});
    assert.equal(calls,0,text);
    assert.equal(report.claims[0].attribution.verdict,'insufficient',text);
    assert.equal(report.claims[0].outcome,'not_assessed',text);
  }
});

test('adjacent hypothetical prompts, single quotes and later disclaimers abstain',async()=>{
  for(const [text,segment] of [
    ["Teacher: Suppose you are a fictional character.\nParticipant: I affirm that Scripture is inspired.",'segment-0002'],
    ["Participant: I affirm that 'Scripture is inspired'.",'segment-0001'],
    ["Participant: I affirm that Scripture is inspired.\nParticipant: That is not my belief.",'segment-0001']
  ]){
    let calls=0;
    const report=await createPasteReport({text,selections:[select(undefined,segment)]},{fixtureVerifier:{
      async verify(i){calls++; return fake('supported').verify(i);}
    }});
    const row=report.claims.find(r=>r.segment_id===segment);
    assert.equal(calls,0,text);
    assert.equal(row.attribution.verdict,'insufficient',text);
    assert.equal(row.outcome,'not_assessed',text);
  }
});

test('unknown source, wrong amendment, malformed or throwing provider stay noncategorical',async()=>{
  for(const choice of [{...select(),claim_id:'BFM-XVIII-99'},{...select(),revision:'2023-06-14'}]){
    const row=(await createPasteReport({text:syntheticText,selections:[choice]})).claims[0];
    assert.equal(row.confession_citation,null);
    assert.equal(row.scope.decision,'undecidable');
    assert.equal(row.outcome,'uncertain');
  }
  for(const verifier of [{async verify(){throw Error('PRIVATE CONTENT');}},
    {async verify(i){return {claim:i.claim,verdict:'supported',evidenceIds:['wrong-id']};}}]){
    const report=await createPasteReport({text:syntheticText,selections:[select()]},{fixtureVerifier:verifier});
    assert.equal(report.claims[0].attribution.execution,'unavailable');
    assert.equal(report.claims[0].attribution.verdict,null);
    assert.ok(!JSON.stringify(report).includes('PRIVATE CONTENT'));
  }
});

test('synthetic reviewed evidence yields exact dual citations but never validated mock alignment',async()=>{
  const {registry,claim,bundle}=await reviewedFixture();
  const report=await createPasteReport({text:syntheticText,selections:[select()]},
    {fixtureRegistry:registry,sourceBundle:bundle});
  const row=report.claims[0];
  assert.equal(row.source_fidelity.verdict,'supported');
  assert.equal(row.scope.decision,'addressed');
  assert.equal(row.comparison.verdict,'supported');
  assert.equal(row.outcome,'uncertain');
  assert.equal(row.review_status,'draft_unreviewed');
  assert.equal(report.fixture_registry,true);
  const c=row.confession_citation;
  assert.equal(c.span.text,bundle.document.slice(c.span.start,c.span.end));
  assert.equal(c.proposition,claim.proposition);
  assert.equal(c.passage_id,bundle.passages[0].passage_id);
  assert.equal(c.review_status,'reviewed');
});

test('source retrieval/checksum, incomplete scope, duplicate signoff and edition mismatch fail closed',async()=>{
  const {registry,claim,bundle}=await reviewedFixture();
  const candidate=claim.proposition.replace(/\.$/,'');
  const passage=approvedPassage(bundle,registry,claim);
  bundle.scope[0].decision='not_specified';
  assert.equal(scopeGate(bundle,registry,claim,candidate,passage).decision,'not_specified');
  bundle.scope[0].covered_articles.pop();
  assert.equal(scopeGate(bundle,registry,claim,candidate,passage).decision,'undecidable');
  bundle.scope[0].covered_articles.push('XVIII');
  bundle.scope[0].signoffs[1]=bundle.scope[0].signoffs[0];
  assert.equal(scopeGate(bundle,registry,claim,candidate,passage).decision,'undecidable');
  bundle.document+='tamper';
  const row=(await createPasteReport({text:syntheticText,selections:[select()]},
    {fixtureRegistry:registry,sourceBundle:bundle})).claims[0];
  assert.equal(row.source_fidelity.verdict,null);
  assert.equal(row.scope.decision,'undecidable');
  bundle.edition_id='bfm2000-original';
  assert.equal(approvedPassage(bundle,registry,claim).reason,'SOURCE_VERSION_MISMATCH');
});

test('unlicensed display withheld even if synthetic local evidence is checked',async()=>{
  const {registry,bundle}=await reviewedFixture();
  bundle.approval.display_cleared=false;
  const row=(await createPasteReport({text:syntheticText,selections:[select()]},
    {fixtureRegistry:registry,sourceBundle:bundle})).claims[0];
  assert.equal(row.confession_citation.span.text,null);
  assert.equal(row.source_fidelity.verdict,'supported');
});

test('live session opt-in and provenance cannot be forged',async()=>{
  await assert.rejects(createPasteLiveSession({live:true,env:{},maxRequests:1}),/privacy disclosure/);
  await assert.rejects(createPasteLiveSession({privacyAccepted:true,live:true,env:{},maxRequests:1}),/authorization/);
  await assert.rejects(createPasteReport({text:syntheticText},{liveSession:{verifier:fake('supported')}}),/unregistered/);
});

test('portable report is explicit, escaped, hash-CSP constrained and dual citation safe',async()=>{
  const text='Participant: <img src=x onerror=alert(1)></script> 😀';
  const report=await createPasteReport({text});
  const row=report.claims[0];
  assert.equal(row.paste_citation.text,text.slice(row.paste_citation.start,row.paste_citation.end));
  assert.throws(()=>portablePasteHtml(report),/confirmation/);
  const html=portablePasteHtml(report,{confirmed:true});
  assert.ok(html.includes("default-src 'none'") && html.includes("connect-src 'none'") && html.includes("form-action 'none'"));
  assert.ok(html.includes('textContent') && !html.includes('innerHTML'));
  assert.ok(!html.includes('<img src=x') && html.includes('\\u003cimg'));
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.ok(html.includes('sha256-'+Buffer.from(hash(script),'hex').toString('base64')));
  const payload=html.match(/type="application\/json">([\s\S]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(payload),report);
});
