import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalAttributionEngine,ATTRIBUTION_RUBRIC_FINGERPRINT } from '../src/evaluation/local-speaker-attribution.mjs';
import { runShadow } from '../src/evaluation/public-figure-shadow.mjs';
import { hashText,atlasFingerprint } from '../src/reviewed-evidence.mjs';
import { syntheticAtlas } from './helpers/synthetic-atlas.mjs';

const model='review-judge:local-v1', modelDigest='a'.repeat(64), runtimeVersion='0.test';
const config={model,modelDigest,runtimeVersion};
const claim='The speaker affirms proposition A.';
const evidence=[{id:'span-a',text:'Synthetic excerpt.'},{id:'span-b',text:'Synthetic context.'}];
const input={speaker:'Example Author',claim,evidence,contextSpanIds:['span-b']};
const decision={verdict:'reports',basis:'other_view_reported',evidenceIds:['span-a','span-b']};
const chat={model,done:true,done_reason:'stop',message:{role:'assistant',content:JSON.stringify(decision)},
  prompt_eval_count:100,eval_count:30};
function mock({reply=chat,tags,version=runtimeVersion,drift=false}={}){
  const calls=[];let tagCalls=0;
  const fetchImpl=async(url,opts)=>{
    calls.push({url,opts});
    if(url.endsWith('/api/version'))return Response.json({version});
    if(url.endsWith('/api/tags')){
      tagCalls++;
      return Response.json(tags??{models:[{name:model,model,digest:drift&&tagCalls>1?'b'.repeat(64):modelDigest}]});
    }
    assert.ok(url.endsWith('/api/chat'));
    return reply instanceof Response?reply:Response.json(reply);
  };
  return {calls,engine:createLocalAttributionEngine({...config,fetchImpl})};
}
test('pins local runtime and manifest, sends bounded structured request, returns an unscored reviewer finding',async()=>{
  const {engine,calls}=mock(),r=await engine.verify(input);
  assert.deepEqual(calls.map(x=>new URL(x.url).pathname),['/api/version','/api/tags','/api/chat','/api/version','/api/tags']);
  assert.ok(calls.every(x=>x.opts.redirect==='error'&&x.opts.signal===calls[0].opts.signal));
  const req=JSON.parse(calls[2].opts.body);
  assert.equal(req.truncate,false);assert.equal(req.shift,false);assert.equal(req.think,false);
  assert.equal(req.options.num_predict,384);assert.equal(req.options.num_ctx,8192);
  assert.deepEqual(JSON.parse(req.messages[1].content).contextSpanIds,['span-b']);
  assert.equal(r.verdict,'reports');assert.equal(r.probabilities,null);assert.equal(r.rationaleCode,'other_view_reported');
  assert.equal(r.model,engine.expectedModel);assert.equal(r.rubricFingerprint,ATTRIBUTION_RUBRIC_FINGERPRINT);
});
test('rejects remote endpoints, missing pins, invalid context and cloud aliases before generation',async()=>{
  for(const c of [{endpoint:'https://example.org'},{endpoint:'http://127.0.0.1:11434/path'},
    {modelDigest:''},{model:'judge:cloud'},{model:'judge'},{maxOutputTokens:0},{id:['local-judge']}]){
    assert.throws(()=>createLocalAttributionEngine({...config,...c}));
  }
  const {engine,calls}=mock();
  await assert.rejects(engine.verify({...input,contextSpanIds:['unverified']}),/INVALID_CONTEXT/);
  await assert.rejects(engine.verify({...input,evidence:[{id:'span-b',text:'x'.repeat(32000)}]}),/INPUT_LIMIT/);
  assert.equal(calls.length,0);
});
test('preflight rejects wrong digest, remote models, duplicate tags and wrong runtime',async()=>{
  for(const opts of [
    {version:'wrong'},{tags:{models:[]}},{tags:{models:[{name:model,digest:'b'.repeat(64)}]}},
    {tags:{models:[{name:model,digest:modelDigest,remote_host:'https://remote'}]}},
    {tags:{models:[{name:model,digest:modelDigest},{name:model,digest:modelDigest}]}}
  ]){
    const {engine,calls}=mock(opts);await assert.rejects(engine.verify(input),/MISMATCH/);
    assert.ok(!calls.some(x=>x.url.endsWith('/api/chat')));
  }
  await assert.rejects(mock({drift:true}).engine.verify(input),/MODEL_MISMATCH/);
});
test('malformed, truncated, over-budget, or unrelated response is an error, never unclear',async()=>{
  const invalid=[
    {...chat,done_reason:'length'},{...chat,model:'another:tag'},{...chat,remote_model:'remote'},
    {...chat,eval_count:385},{...chat,prompt_eval_count:8190},
    {...chat,message:{...chat.message,tool_calls:{unexpected:true}}},
    {...chat,message:{role:'assistant',content:'not JSON'}},
    ...[
      {...decision,evidenceIds:['invented']},{...decision,evidenceIds:['span-a','span-a']},
      {...decision,basis:'direct_affirmation'},{...decision,basis:['other_view_reported']},{...decision,evidenceIds:[]},
      {...decision,confidence:1},
    ].map(x=>({...chat,message:{role:'assistant',content:JSON.stringify(x)}})),
  ];
  for(const reply of invalid) await assert.rejects(mock({reply}).engine.verify(input));
  await assert.rejects(mock({reply:new Response('x'.repeat(70_000))}).engine.verify(input),/RESPONSE_LIMIT/);
  await assert.rejects(mock({reply:new Response('sensitive error',{status:503})}).engine.verify(input),/HTTP_ERROR/);
});
test('one deadline aborts a stalled transport without leaking its error',async()=>{
  const engine=createLocalAttributionEngine({...config,timeoutMs:10,fetchImpl:async(_url,{signal})=>
    new Promise((_,reject)=>{const keepAlive=setTimeout(()=>reject(Error('unexpected')),1000);
      signal.addEventListener('abort',()=>{clearTimeout(keepAlive);reject(Error('private input'));},{once:true});})});
  await assert.rejects(engine.verify(input),/TIMEOUT/);
});

// Synthetic discourse challenges, not measured model accuracy or gold labels.
const challenges=[
  ['opponent quotation','Another writer says A; I am describing that view.','reports','other_view_reported'],
  ['historical summary','In the past, that school taught A.','reports','other_view_reported'],
  ['rhetorical question','Would anyone say A?','unclear','hypothetical_or_question'],
  ['conditional assent','If B were true, I would accept A.','unclear','conditional_or_qualified'],
  ['nested negation','It is not impossible that the opponent is not wrong about A.','unclear','ambiguous_speaker_or_negation'],
  ['speaker shift','An unnamed interlocutor: A.','unclear','ambiguous_speaker_or_negation'],
  ['missing context','... therefore A ...','unclear','conflicting_or_missing_context'],
  ['explicit rejection','I deny A.','rejects','direct_rejection'],
  ['explicit endorsement','I affirm A.','endorses','direct_affirmation'],
];
test('synthetic challenge fixtures preserve distinct mocked discourse labels, not fidelity labels',async()=>{
  for(const [name,text,verdict,basis] of challenges){
    const reply={...chat,message:{role:'assistant',content:JSON.stringify({verdict,basis,evidenceIds:['span-a']})}};
    const r=await mock({reply}).engine.verify({...input,evidence:[{id:'span-a',text},{id:'span-b',text:'Synthetic context.'}]});
    assert.equal(r.verdict,verdict,name);assert.equal(r.rationaleCode,basis,name);assert.equal(r.probabilities,null,name);
  }
});
test('shadow runner invokes attribution only under the explicit budget and retains safe rationale code',async()=>{
  const atlas=syntheticAtlas(),p=atlas.cases[0].propositions[0],source=atlas.sources[0],text='Synthetic local transport fixture.';
  const row={id:'example-row',caseId:'example-case',propositionId:p.id,sourceId:source.id,sourceEdition:source.edition,
    propositionLocator:p.locator,propositionSha256:hashText(p.text),task:'speaker_attribution',speaker:'Example Author',
    contextSpanIds:['span-a'],spans:[{id:'span-a',sourceId:source.id,sourceEdition:source.edition,locator:'Section 1',
      text,sha256:hashText(text),rightsStatus:'synthetic',rightsReference:'synthetic fixture'}]};
  const dataset={schemaVersion:'theoverify-shadow-v1',kind:'synthetic_fixture',sourceVersion:atlas.sourceVersion,
    atlasSha256:atlasFingerprint(atlas),rows:[row]};
  const {engine,calls}=mock({reply:{...chat,message:{role:'assistant',content:JSON.stringify({...decision,evidenceIds:['span-a']})}}});
  const mocked={...engine,kind:'mock'};
  let r=await runShadow({atlas,dataset,engines:[mocked],mode:'mock'});
  assert.equal(r.rows[0].results[0].status,'budget_exhausted');assert.equal(calls.length,0);
  r=await runShadow({atlas,dataset,engines:[mocked],mode:'mock',maxReasoningCalls:1});
  assert.equal(r.reasoningCalls,1);assert.equal(r.rows[0].results[0].rationaleCode,'other_view_reported');
  assert.equal(r.rows[0].results[0].probabilities,null);assert.equal(r.publicationEligible,false);
  assert.equal(r.rows[0].route,'human_review');assert.ok(!JSON.stringify(r).includes(text));
});
