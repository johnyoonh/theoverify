import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { attestationMessage, humanReviewOverlay, REVIEW_SCHEMA } from '../src/translation-fidelity/human-review.mjs';
import { digest } from '../src/translation-fidelity/contract.mjs';
import { demoRequest, fixtureVerifier } from '../src/translation-fidelity/fixture.mjs';
import { validateRequest, textHashes, span, jobsFor, hash } from '../src/translation-fidelity/contract.mjs';
import { createReport, verifyJobs, fixtureProvenance, liveProvenance, normalizeResult } from '../src/translation-fidelity/verify.mjs';
import { createLiveSession } from '../src/translation-fidelity/live.mjs';
import { PROVIDERS, SMOKE_CAPS, CallBudget, createJsonChatVerifier } from '../src/translation-fidelity/providers.mjs';
import { validateReport, portableHtml } from '../src/translation-fidelity/report.mjs';

const one = () => { const r=demoRequest(); r.segments=r.segments.slice(0,1); return r; };
function change(r, changes) {
  Object.assign(r.segments[0],changes);
  r.segments[0].hashes=textHashes(r.segments[0]);
  return r;
}
test('offline local checks, injected negation/actors, missing and no false approval',async()=>{
  const report=await createReport(demoRequest());
  assert.equal(report.semantic_mode,'not_requested');
  assert.equal(report.segments[0].local.status,'no_diagnostic_finding');
  assert.ok(report.segments[1].local.findings.some(x=>x.code==='NEGATION_CHANGED' &&
    x.source_spans[0].text==='not' && x.back_spans.length===0));
  assert.ok(report.segments[2].local.findings.some(x=>x.code==='ACTOR_OR_FATHER_SON_CHANGED'));
  assert.equal(report.segments[5].local.abstention,'BACK_TRANSLATION_MISSING');
  assert.ok(report.segments.every(s=>s.release_blocked && s.review.status==='draft_unreviewed' &&
    s.confessional_comparison===null && s.semantic.length===0));
});
test('scripture locator, modality, quotation and paraphrase are lexical diagnostics only',async()=>{
  const r=change(one(),{source:'John said “The Son must go.” See John 3:16.',
    back_translation:'Mark said “The Son may depart.” See John 3:17.'});
  const s=(await createReport(r)).segments[0];
  for(const code of ['QUOTATION_OR_ATTRIBUTION_CHANGED','SCRIPTURE_REFERENCE_CHANGED','MODALITY_CHANGED'])
    assert.ok(s.local.findings.some(x=>x.code===code));
  assert.equal(s.semantic.length,0);
  assert.equal(s.review.status,'draft_unreviewed');
});
test('fixture distinguishes supported, contradicted and insufficient in both directions',async()=>{
  const r=await createReport(demoRequest(),{fixtureVerifier});
  for(const [i, verdict] of [[0,'supported'],[1,'contradicted'],[2,'contradicted'],[3,'contradicted'],[4,'insufficient']]) {
    assert.equal(r.segments[i].semantic.length,2);
    for(const finding of r.segments[i].semantic) {
      assert.equal(finding.verdict,verdict);
      assert.equal(finding.execution,'offline_fixture');
      assert.equal(finding.review.status,'draft_unreviewed');
      assert.equal(finding.confidence,null);
      assert.equal(finding.attributed_evidence.length,verdict==='insufficient'?0:1);
    }
  }
  assert.equal(r.execution.attempts,0);
  assert.equal(r.provenance.backend,'offline_fixture');
  assert.doesNotThrow(()=>validateReport(JSON.parse(JSON.stringify(r))));
});
test('uses optional batch interface with identical evidence and explicit verbatim frames',async()=>{
  const r=change(one(),{source:'The Son spoke. The Father listened.',
    source_claims:[{start:0,end:14},{start:15,end:35}]});
  const calls=[];
  const verifier={async verify(){throw Error('batch should be used')},
    async verifyMany(inputs){calls.push(inputs);return inputs.map(i=>({claim:i.claim,verdict:'insufficient',evidenceIds:[]}));}};
  const report=await createReport(r,{fixtureVerifier:verifier});
  assert.equal(calls.length,2);
  assert.equal(calls[0].length,2);
  assert.deepEqual(calls[0][0].evidence,calls[0][1].evidence);
  assert.notDeepEqual(calls[0][0].evidence,calls[1][0].evidence);
  assert.ok(report.segments[0].semantic.every(x=>x.verdict==='insufficient'));
});
test('invalid response, absent evidence, invalid probability, unrelated claim, and outage fail closed',async()=>{
  const job=jobsFor(one().segments[0])[0], claim=job.claim.text;
  const good={claim,verdict:'supported',evidenceIds:['e0']};
  for(const result of [
    {...good,evidenceIds:['foreign']},{...good,evidenceIds:[]},{...good,claim:'unrelated'},
    {...good,probabilities:{supported:1.1,contradicted:0,insufficient:0}},
    {...good,probabilities:{supported:0.4,contradicted:0.5,insufficient:0.1}},
    {...good,confidence:NaN},null
  ]) {
    const [finding]=await verifyJobs([job],{async verify(){return result}},'offline_fixture',fixtureProvenance());
    assert.equal(finding.execution,'unavailable');assert.equal(finding.verdict,null);
  }
  const [finding]=await verifyJobs([job],{async verify(){throw Error('PRIVATE KEY OR TEXT')}},
    'offline_fixture',fixtureProvenance());
  assert.equal(finding.verdict,null);
  assert.doesNotMatch(JSON.stringify(finding),/PRIVATE KEY/);
});
test('mock, cache hit or model mismatch cannot be normalized as live',async()=>{
  const job=jobsFor(one().segments[0])[0];
  const provenance=liveProvenance({model:'jev-1.13.0',rubricFingerprint:hash('rubric'),buildFingerprint:hash('build')});
  const good={claim:job.claim.text,verdict:'supported',evidenceIds:['e0'],
    probabilities:{supported:0.9,contradicted:0.02,insufficient:0.08},confidence:0.9,
    provider:'jev',model:provenance.model,rubricFingerprint:provenance.rubric_fingerprint};
  for(const result of [{...good,provider:'fixture'},{...good,cacheHit:true},{...good,model:'jev-latest'},
    {...good,rubricFingerprint:hash('other')}]) {
    assert.throws(()=>normalizeResult(job,result,'live',provenance));
  }
  // Pure contract-shape validation is not live execution.
  assert.equal(normalizeResult(job,good,'live',provenance).verdict,'supported');
  const fakeVerifier={async verify(){return good}};
  const [f]=await verifyJobs([job],fakeVerifier,'live',provenance);
  assert.equal(f.execution,'unavailable');assert.equal(f.verdict,null);
  await assert.rejects(createReport(one(),{liveSession:{verifier:fakeVerifier,provenance}}));
});
test('unsupported locale and missing input abstain without calling provider',async()=>{
  const r=one();r.locale='ps-PK';
  let calls=0;
  const report=await createReport(r,{fixtureVerifier:{async verify(){calls++;throw Error()}}});
  assert.equal(calls,0); assert.equal(report.segments[0].local.abstention,'UNSUPPORTED_LOCALE');
  const missing=change(one(),{back_translation:' '});
  assert.equal((await createReport(missing)).segments[0].local.status,'abstained');
});
test('schema/hash mismatch, private input, and malformed Unicode rejected',()=>{
  const r=one();r.schema_version='unknown';assert.throws(()=>validateRequest(r));
  const bad=one();bad.segments[0].source+='x';assert.throws(()=>validateRequest(bad));
  const privateField=one();privateField.segments[0].speaker_name='private';assert.throws(()=>validateRequest(privateField));
  assert.throws(()=>validateRequest(change(one(),{source:'\ud800'})));
  assert.deepEqual(span('A😀ب',1,2),{start:1,end:2,text:'😀'});
});
test('live execution is gated before import/key/budget, and missing configuration is blocked',async()=>{
  await assert.rejects(createLiveSession({env:{},maxRequests:1,live:true,rights:'synthetic_non_gold'}));
  const report=await createReport(one(),{blocked:true});
  assert.equal(report.semantic_mode,'unavailable');
  assert.ok(report.segments[0].semantic.every(x=>x.verdict===null && x.execution==='unavailable'));
});
test('portable HTML preserves RTL and escapes script breakouts; no hidden networking or promotion',async()=>{
  const malicious='</script><img src=x onerror=alert(1)> پښتو';
  const r=change(one(),{target:malicious});
  const report=await createReport(r,{fixtureVerifier});
  const html=portableHtml(report);
  assert.ok(html.includes('پښتو'));
  assert.ok(html.includes('\\u003c/script\\u003e'));
  assert.ok(!html.includes(malicious));
  assert.match(html,/textContent/);assert.match(html,/connect-src 'none'/);
  assert.match(html,/dir='auto'/);assert.match(html,/Offline fixture \(mock\)/);
  assert.doesNotMatch(html,/innerHTML|localStorage|fetch\(/);
  const bad=structuredClone(report);bad.segments[0].review.status='reviewed';
  assert.throws(()=>portableHtml(bad));
  const fake=structuredClone(report);fake.segments[0].semantic[0].execution='live';
  assert.throws(()=>portableHtml(fake));
  const malformed=structuredClone(report);malformed.schema_version='v999';
  assert.throws(()=>portableHtml(malformed));
});
test('CLI runs without keys, exports private outputs and builds portable report',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'theoverify-test-'));
  try {
    const output=join(dir,'demo');
    execFileSync(process.execPath,['src/translation-fidelity/demo.mjs',output]);
    const request=join(output,'request.json'), report=join(dir,'local.json'), html=join(dir,'local.html');
    execFileSync(process.execPath,['src/translation-fidelity/cli.mjs','--input',request,'--output',report]);
    const result=validateReport(JSON.parse(await readFile(report,'utf8')));
    assert.equal(result.semantic_mode,'not_requested');
    execFileSync(process.execPath,['src/translation-fidelity/report-cli.mjs','--input',report,'--output',html]);
    assert.match(await readFile(html,'utf8'),/Translation fidelity comparison/);
    assert.throws(()=>execFileSync(process.execPath,['src/translation-fidelity/cli.mjs','--input',report,'--output',join(dir,'invalid.json')],
      {stdio:'ignore'}));
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('signed review overlay: two distinct trusted human roles, bound to report; fixture keys only',async()=>{
  const r=await createReport(one(),{fixtureVerifier});
  const reviewers=[], signatures=[];
  for(const role of ['native','theology']) {
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    const reviewer_id='TEST_'+role;
    reviewers.push({reviewer_id,role,qualification:'synthetic test key; not a human signoff',
      public_key_pem:publicKey.export({type:'spki',format:'pem'}),editor_verified:true});
    const a={report_hash:digest(r),segment_id:r.segments[0].segment_id,role,reviewer_id,
      reviewed_on:'2026-12-15',source_checked:true,decision:'reviewed'};
    signatures.push({...a,signature:sign(null,attestationMessage(a),privateKey).toString('base64')});
  }
  const trust={schema_version:REVIEW_SCHEMA,reviewers};
  const partial={schema_version:REVIEW_SCHEMA,attestations:signatures.slice(0,1)};
  assert.equal(humanReviewOverlay(r,{trust,attestations:partial})[r.segments[0].segment_id].status,'draft_unreviewed');
  const attestations={schema_version:REVIEW_SCHEMA,attestations:signatures};
  assert.equal(humanReviewOverlay(r,{trust,attestations})[r.segments[0].segment_id].status,'reviewed');
  const html=portableHtml(r,{trust,attestations});
  assert.ok(html.includes('"status":"reviewed"'));
  assert.doesNotMatch(html,/TEST_native|TEST_theology|BEGIN PUBLIC KEY/);
  assert.equal(r.segments[0].review.status,'draft_unreviewed');
  assert.equal(r.release_blocked,true);
  const changed=await createReport(change(one(),{target:'changed'}),{fixtureVerifier});
  assert.throws(()=>portableHtml(changed,{trust,attestations}));
  const forged=structuredClone(attestations);forged.attestations[0].signature=signatures[1].signature;
  assert.throws(()=>portableHtml(r,{trust,attestations:forged}));
  const duplicate=structuredClone(trust);duplicate.reviewers[1].public_key_pem=duplicate.reviewers[0].public_key_pem;
  assert.throws(()=>portableHtml(r,{trust:duplicate,attestations}));
});

test('provider registry, code-defined pricing, and smoke caps are frozen',()=>{
  assert.ok(Object.isFrozen(PROVIDERS));
  assert.ok(Object.isFrozen(SMOKE_CAPS));
  assert.equal(SMOKE_CAPS.maxRequests,1);
  assert.equal(SMOKE_CAPS.maxEstimatedTokens,20_000);
  assert.equal(SMOKE_CAPS.maxEstimatedCostUsd,0.01);
  assert.deepEqual(SMOKE_CAPS.allowedRights,['synthetic_non_gold']);
  assert.equal(PROVIDERS.jev.apiKeyEnv,'TYPESAFE_API_KEY');
  assert.equal(PROVIDERS.liquid.apiKeyEnv,'LIQUID_API_KEY_JEVGROUND');
  assert.equal(PROVIDERS.liquid.defaultModel,'d1.3-ultra');
  assert.equal(PROVIDERS.liquid.usdPer1000EstimatedTokens,0.000042);
  assert.equal(PROVIDERS.openai.apiKeyEnv,'OPENAI_API_KEY_JEVGROUND');
  assert.equal(PROVIDERS.openai.usdPer1000EstimatedTokens,0.0001);
  assert.equal(PROVIDERS.gemini.apiKeyEnv,'GEMINI_API_KEY_JEVGROUND');
  assert.equal(PROVIDERS.gemini.usdPer1000EstimatedTokens,0.0001);
  assert.throws(()=>{ SMOKE_CAPS.maxEstimatedCostUsd=99; });
  assert.throws(()=>{ PROVIDERS.liquid.usdPer1000EstimatedTokens=0; });
});

test('multi-provider live sessions run offline via mocked fetch, validate report, and render HTML',async()=>{
  const baseEnv={ THEOVERIFY_LIVE_AUTHORIZATION:'recipient-retention-spend-reviewed' };
  for (const [provider, envKey, expectedModel] of [
    ['liquid','LIQUID_API_KEY_JEVGROUND','d1.3-ultra'],
    ['openai','OPENAI_API_KEY_JEVGROUND','gpt-6.1-terra'],
    ['gemini','GEMINI_API_KEY_JEVGROUND','gemini-2.5-flash'],
  ]) {
    const requests=[];
    const fetchImpl=async (url, init)=>{
      requests.push({ url, headers:init.headers, body:JSON.parse(init.body) });
      const userPayload=JSON.parse(JSON.parse(init.body).messages[1].content);
      const results=userPayload.items.map(item=>({
        claim:item.claim,
        verdict:item.claim.includes('not condemn')?'supported':'contradicted',
        evidenceIds:['e0'],
      }));
      return { ok:true, async json(){ return { choices:[{ message:{ content:JSON.stringify({ results }) } }] }; } };
    };
    const env={ ...baseEnv, [envKey]:'secret-test-key' };
    const session=await createLiveSession({
      env, provider, live:true, rights:'synthetic_non_gold', maxRequests:1, smoke:true, fetchImpl,
    });
    assert.equal(session.provenance.backend, provider);
    assert.equal(session.provenance.model, expectedModel);
    assert.equal(session.provenance.dependency_revision, null);

    const req=demoRequest();
    req.segments=req.segments.slice(0,2);
    // Single-direction batch for segment 0 only to keep total requests within smoke maxRequests=1
    const jobs=jobsFor(req.segments[1]).filter(j=>j.direction==='back_to_source');
    const results=await verifyJobs(jobs, session.verifier, 'live', session.provenance, session);
    assert.equal(requests.length,1);
    assert.equal(requests[0].url, PROVIDERS[provider].endpoint);
    assert.equal(requests[0].headers.Authorization, 'Bearer secret-test-key');
    assert.equal(requests[0].body.store, provider==='openai'?false:undefined);
    assert.equal(session.budget.snapshot.requestsReserved,1);
    assert.equal(results[0].execution,'live');
    assert.equal(results[0].verdict,'contradicted');

    // Also verify full report + portableHtml for single-direction-free segment via createReport (non-smoke 2 attempts)
    const twoReqSession=await createLiveSession({
      env:{ ...env, JEV_MAX_ESTIMATED_USD:'0.05', JEV_MAX_ESTIMATED_TOKENS:'20000' },
      provider, live:true, rights:'synthetic_non_gold', maxRequests:2, fetchImpl,
    });
    const oneSeg=one();
    const report=await createReport(oneSeg,{ liveSession:twoReqSession });
    assert.equal(report.semantic_mode,'live');
    assert.equal(report.provenance.backend,provider);
    assert.equal(report.execution.attempts,2);
    assert.doesNotThrow(()=>validateReport(JSON.parse(JSON.stringify(report))));
    const html=portableHtml(report);
    assert.ok(html.includes('"backend":"'+provider+'"'));
    assert.ok(html.includes('Recorded live '));
    assert.doesNotMatch(html,/secret-test-key/);
  }
});

test('multi-provider smoke caps, model allowlist, budget, and fail-closed errors',async()=>{
  const env={
    THEOVERIFY_LIVE_AUTHORIZATION:'recipient-retention-spend-reviewed',
    LIQUID_API_KEY_JEVGROUND:'secret-liquid-key',
    OPENAI_API_KEY_JEVGROUND:'secret-openai-key',
  };
  await assert.rejects(createLiveSession({ env, provider:'liquid', live:true, rights:'original_cleared', maxRequests:1, smoke:true }));
  await assert.rejects(createLiveSession({ env, provider:'liquid', live:true, rights:'synthetic_non_gold', maxRequests:2, smoke:true }));
  await assert.rejects(createLiveSession({ env, provider:'liquid', model:'unpinned-model', live:true, rights:'synthetic_non_gold', maxRequests:1, smoke:true }));
  await assert.rejects(createLiveSession({ env:{ ...env, LIQUID_API_KEY_JEVGROUND:'' }, provider:'liquid', live:true, rights:'synthetic_non_gold', maxRequests:1, smoke:true }));
  await assert.rejects(createLiveSession({ env:{ LIQUID_API_KEY_JEVGROUND:'k' }, provider:'liquid', live:true, rights:'synthetic_non_gold', maxRequests:1, smoke:true }));

  const budget=new CallBudget({ maxRequests:1, maxEstimatedCostUsd:0.01, maxEstimatedTokens:20_000 });
  assert.throws(()=>budget.reserve({ estimatedTokens:20_001, estimatedCostUsd:0.001 }));
  assert.throws(()=>budget.reserve({ estimatedTokens:100, estimatedCostUsd:0.011 }));
  assert.equal(budget.snapshot.requestsReserved,0);

  const job=jobsFor(one().segments[0])[0];
  const badJsonVerifier=createJsonChatVerifier({
    provider:'openai', model:'gpt-6.1-terra', apiKey:'secret-openai-key',
    fetchImpl:async ()=>({ ok:true, async json(){ return { choices:[{ message:{ content:'not-json' } }] }; } }),
  });
  const [f1]=await verifyJobs([job], badJsonVerifier, 'offline_fixture', fixtureProvenance());
  assert.equal(f1.execution,'unavailable');
  assert.equal(f1.verdict,null);

  const httpErrorVerifier=createJsonChatVerifier({
    provider:'openai', model:'gpt-6.1-terra', apiKey:'secret-openai-key',
    fetchImpl:async ()=>{ throw new Error('Bearer secret-openai-key failed'); },
  });
  const [f2]=await verifyJobs([job], httpErrorVerifier, 'offline_fixture', fixtureProvenance());
  assert.equal(f2.execution,'unavailable');
  assert.equal(f2.verdict,null);
  assert.doesNotMatch(JSON.stringify(f2),/secret-openai-key/);
});
