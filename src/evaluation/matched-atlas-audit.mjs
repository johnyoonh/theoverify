import { hashText,atlasFingerprint,locateProposition } from '../reviewed-evidence.mjs';
import { runShadow,validateShadowDataset,TASK_LABELS } from './public-figure-shadow.mjs';

const LABELS=TASK_LABELS.source_fidelity;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const key=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{1,119}$/.test(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=512;
const fail=x=>{throw new TypeError('Invalid matched audit: '+x);};
const order=(a,b)=>a<b?-1:a>b?1:0;
const digest=x=>hashText(JSON.stringify(x));
const compareKey=r=>JSON.stringify([r.caseId,r.propositionId,r.task]);
// Remove only the experimental factors. Different backend/runtime settings
// are not an isolated order/prior/rotation experiment.
export function deciderRuntimeFingerprint(config){
  if(!config||typeof config!=='object'||Array.isArray(config))fail('missing Decider runtime configuration');
  const factors=new Set(['level','prior','priorStrength','canonicalOrder']);
  return digest(Object.fromEntries(Object.entries(config).filter(([k])=>!factors.has(k)).sort(([a],[b])=>order(a,b))));
}
const publicURL=url=>{try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const isPersonal=(c,s,atlas)=>s.attribution==='personal'&&s.sourceType==='individual_primary'&&
  atlas.figures.some(f=>f.id===c.figureId&&f.name===s.author);

function validateManifest(m,atlas){
  if(m?.schemaVersion!=='theoverify-matched-audit-v1'||m.atlasSha256!==atlasFingerprint(atlas)||
     !Array.isArray(m.caseIds)||!m.caseIds.length||new Set(m.caseIds).size!==m.caseIds.length||
     m.caseIds.some(id=>!atlas.cases.some(c=>c.id===id))||
     !Array.isArray(m.profiles)||m.profiles.length>8||
     !Number.isInteger(m.maxReasoningCalls)||m.maxReasoningCalls<0||m.maxReasoningCalls>200)
    fail('manifest, corpus or budget');
  const ids=new Set();
  for(const p of m.profiles){
    if(!key(p?.id)||ids.has(p.id)||!Object.hasOwn(TASK_LABELS,p.task)||
       !['anyjev-decider','nli','local-attribution'].includes(p.family)||
       !hex(p.modelFingerprint)||!hex(p.configFingerprint)||!hex(p.rubricFingerprint))fail('profile identity');
    ids.add(p.id);
    if(p.family==='anyjev-decider'){
      if(p.task!=='source_fidelity'||!hex(p.gatewayFingerprint)||!hex(p.runtimeFingerprint)||!['raw','L0'].includes(p.level)||
         !['none','content_free'].includes(p.prior)||(p.level==='raw'&&p.prior!=='none')||
         !Array.isArray(p.optionOrder)||p.optionOrder.length!==3||new Set(p.optionOrder).size!==3||
         p.optionOrder.some(x=>!LABELS.includes(x)))fail('Decider profile');
    }else if(!text(p.expectedModel)||!p.expectedModel.includes('@sha256:'+p.modelFingerprint)||
       (p.family==='nli'?p.task!=='source_fidelity':p.task!=='speaker_attribution'))fail('model/task mismatch');
  }
  return m;
}

export function auditInputFingerprint(row){
  return digest({task:row.task,caseId:row.caseId,propositionId:row.propositionId,
    sourceId:row.sourceId,sourceEdition:row.sourceEdition,propositionSha256:row.propositionSha256,
    spans:row.spans.map(s=>({id:s.id,sha256:s.sha256,locator:s.locator})),
    contextSpanIds:row.contextSpanIds??[]});
}

function profileRecord(p){
  return {id:p.id,task:p.task,family:p.family,modelFingerprint:p.modelFingerprint,
    configFingerprint:p.configFingerprint,rubricFingerprint:p.rubricFingerprint,
    ...(p.family==='anyjev-decider'?{gatewayFingerprint:p.gatewayFingerprint,runtimeFingerprint:p.runtimeFingerprint,level:p.level,prior:p.prior,optionOrder:[...p.optionOrder]}:{expectedModel:p.expectedModel})};
}
function wrapEngine(profile,engine,mode){
  if(!engine||engine.id!==profile.id||engine.task!==profile.task||engine.configFingerprint!==profile.configFingerprint||
     engine.kind!==mode||typeof engine.verify!=='function'||
     (engine.tier??'baseline')!==(profile.task==='speaker_attribution'?'reasoning':'baseline'))
    fail('configured engine does not match profile');
  return {...engine,expectedRubric:profile.rubricFingerprint,
    expectedModel:profile.expectedModel,
    requireDecisionIdentity:profile.family==='anyjev-decider',
    async verify(input){
      const result=await engine.verify(input);
      if(result?.rubricFingerprint!==profile.rubricFingerprint)fail('rubric drift');
      if(profile.task==='source_fidelity'&&result.claim!==input.claim)fail('claim drift');
      if(profile.family==='anyjev-decider'){
        const raw=result.raw,d=raw?.diagnostics;
        if(result.provider!=='anyjev-decider'||raw?.decisionIdentityVerified!==true||
           raw.configuredCheckpoint!==profile.modelFingerprint||raw.config?.modelSha256!==profile.modelFingerprint||
           raw.gatewayFingerprint!==profile.gatewayFingerprint||deciderRuntimeFingerprint(raw.config)!==profile.runtimeFingerprint||raw.level!==profile.level||
           d?.prior_method!==profile.prior||d.prior_strength!==(profile.prior==='content_free'?1:0)||
           JSON.stringify(raw.optionOrder)!==JSON.stringify(profile.optionOrder))fail('Decider profile drift');
      }else if(result.model!==profile.expectedModel||
          result.provider!==(profile.family==='nli'?'nli-local':'ollama-local-attribution'))fail('model/provider drift');
      return result;
    }};
}

function pairKind(a,b){
  if(a.task!==b.task)return null;
  if(a.family!==b.family||a.modelFingerprint!==b.modelFingerprint)return 'cross_engine';
  if(a.rubricFingerprint!==b.rubricFingerprint)return null;
  if(a.family!=='anyjev-decider'||a.runtimeFingerprint!==b.runtimeFingerprint)return null;
  const sameOrder=JSON.stringify(a.optionOrder)===JSON.stringify(b.optionOrder);
  if(a.level===b.level&&a.prior===b.prior&&!sameOrder)return 'between_order';
  if(a.level==='L0'&&b.level==='L0'&&a.prior!==b.prior&&sameOrder)return 'prior_mode';
  if(a.level!==b.level&&a.prior==='none'&&b.prior==='none'&&sameOrder)return 'rotation';
  return null;
}

export function summarizeMatched(rows,profiles){
  const comparisons=[];
  for(let i=0;i<profiles.length;i++)for(let j=i+1;j<profiles.length;j++){
    const a=profiles[i],b=profiles[j],kind=pairKind(a,b);
    if(!kind)continue;
    for(const scope of ['single_passage','aggregate','discourse_context']){
      const group=rows.filter(r=>r.task===a.task&&r.scope===scope);
      if(!group.length)continue;
      let matched=0,disagreements=0,providerErrorPairs=0,notRunPairs=0,maxProbabilityDelta=null;
      for(const row of group){
        const x=row.results.find(r=>r.engineId===a.id),y=row.results.find(r=>r.engineId===b.id);
        if(x?.status!=='ok'||y?.status!=='ok'){
          if(x?.status==='provider_error'||y?.status==='provider_error')providerErrorPairs++;
          else notRunPairs++;
          continue;
        }
        matched++;if(x.verdict!==y.verdict)disagreements++;
        if(x.probabilities&&y.probabilities){
          const delta=Math.max(...TASK_LABELS[a.task].map(k=>Math.abs(x.probabilities[k]-y.probabilities[k])));
          maxProbabilityDelta=maxProbabilityDelta===null?delta:Math.max(maxProbabilityDelta,delta);
        }
      }
      comparisons.push({task:a.task,scope,kind,left:a.id,right:b.id,expected:group.length,matched,
        disagreements,providerErrorPairs,notRunPairs,rate:matched?disagreements/matched:null,maxProbabilityDelta});
    }
  }
  const rotationDiagnostics=[];
  for(const p of profiles.filter(p=>p.family==='anyjev-decider'&&p.level==='L0')){
    for(const scope of ['single_passage','aggregate']){
      const relevant=rows.filter(r=>r.task===p.task&&r.scope===scope);
      if(!relevant.length)continue;
      const values=relevant.map(r=>r.results.find(x=>x.engineId===p.id))
        .filter(r=>r?.status==='ok'&&Number.isFinite(r.diagnostics?.order_flip_raw)).map(r=>r.diagnostics.order_flip_raw);
      rotationDiagnostics.push({profileId:p.id,scope,expected:relevant.length,observed:values.length,
        unavailable:relevant.length-values.length,itemsWithRawFlip:values.filter(x=>x>0).length,
        fractionWithRawFlip:values.length?values.filter(x=>x>0).length/values.length:null,
        meanWithinItemRawFlip:values.length?values.reduce((a,b)=>a+b,0)/values.length:null});
    }
  }
  return {comparisons,rotationDiagnostics,unmatchedProfiles:profiles.flatMap((a,i)=>profiles.slice(i+1).filter(b=>a.task===b.task&&!pairKind(a,b)).map(b=>({left:a.id,right:b.id,reason:'not_an_isolated_matched_contrast'})))};
}

const PRIORITIES=['source_access_incomplete','missing_authorized_passage','missing_authorized_context','provider_error',
  'missing_passage_attribution','uncertain_evidence','engine_disagreement','low_answer_mass','raw_order_instability',
  'low_margin','reasoning_budget_exhausted','discourse_attribution_review','insufficient_cross_engine_comparison'];
export function makeReviewQueue(rows,blocked){
  const items=[...blocked.map(r=>({...r,status:'blocked'})),...rows.map(r=>({
    rowId:r.rowId,caseId:r.caseId,propositionId:r.propositionId,sourceId:r.sourceId,sourceURL:r.sourceURL,
    task:r.task,scope:r.scope,spans:r.spans,status:'human_review',
    reasons:[...new Set([...r.reasons,...(r.results.some(x=>x.status==='ok'&&x.diagnostics?.order_flip_raw>0)?['raw_order_instability']:[])])],
  }))];
  function rank(item){return PRIORITIES.map(k=>item.reasons.includes(k)?1:0);}
  return items.sort((a,b)=>{
    const x=rank(a),y=rank(b);
    for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i];
    return order(JSON.stringify([a.caseId,a.propositionId,a.task,a.rowId]),JSON.stringify([b.caseId,b.propositionId,b.task,b.rowId]));
  }).map((item,index)=>({...item,queuePosition:index+1,reviewStatus:'draft_unreviewed',publicationEligible:false}));
}

/** A plan may have no evidence and invokes nothing. Local mode requires explicit trusted engines. */
export async function runMatchedAudit({atlas,manifest,dataset,engines=[],mode='plan'}){
  validateManifest(manifest,atlas);
  if(!['plan','mock','local'].includes(mode)||!Array.isArray(engines))fail('execution mode');
  const profiles=manifest.profiles.map(profileRecord);
  if(mode==='plan'&&engines.length)fail('plan must not load executable engines');
  if(mode!=='plan'&&(!dataset||!profiles.length||engines.length!==profiles.length||
      new Set(engines.map(e=>e.id)).size!==engines.length))fail('explicit dataset and matching engine registry required');
  const configured=mode==='plan'?profiles.map(p=>({id:p.id,task:p.task,configFingerprint:p.configFingerprint,
    tier:p.task==='speaker_attribution'?'reasoning':'baseline',verify:()=>{throw Error('plan only');}})):
    profiles.map(p=>wrapEngine(p,engines.find(e=>e.id===p.id),mode));
  if(dataset)validateShadowDataset(dataset,atlas);
  const prepared=new Map();
  for(const row of dataset?.rows??[]){
    if(!manifest.caseIds.includes(row.caseId))continue;
    const k=compareKey(row);
    if(prepared.has(k))fail('multiple prepared bundles for one proposition/task');
    prepared.set(k,row);
  }
  const blocked=[],expanded=[],metadata=new Map();
  for(const caseId of manifest.caseIds){
    const c=atlas.cases.find(x=>x.id===caseId);
    for(const p of c.propositions){
      const s=atlas.sources.find(x=>x.id===p.sourceId);
      if(!s)fail('unknown atlas source');
      const tasks=['source_fidelity',...(isPersonal(c,s,atlas)?['speaker_attribution']:[])];
      for(const task of tasks){
        const target={caseId,propositionId:p.id,sourceId:s.id,sourceURL:publicURL(s.url),task};
        const row=prepared.get(compareKey(target));
        if(!row){
          const reason=s.accessStatus!=='opened'||p.evidenceKind==='insufficient'?'source_access_incomplete':
            task==='speaker_attribution'?'missing_authorized_context':'missing_authorized_passage';
          blocked.push({...target,rowId:'blocked-'+digest(target).slice(0,24),scope:task==='speaker_attribution'?'discourse_context':'aggregate',
            spans:[],reasons:[reason,'independent_human_review_required']});
          continue;
        }
        locateProposition(atlas,row);
        const variants=task==='speaker_attribution'?[{scope:'discourse_context',spans:row.spans}]:
          [...row.spans.map(span=>({scope:'single_passage',spans:[span]})),
            ...(row.spans.length>1?[{scope:'aggregate',spans:row.spans}]:[])];
        for(const variant of variants){
          const rowId='audit-'+digest([row.id,variant.scope,variant.spans.map(s=>s.id)]).slice(0,32);
          const expandedRow={...row,id:rowId,spans:variant.spans};
          expanded.push(expandedRow);
          metadata.set(rowId,{...target,scope:variant.scope,preparedRowId:row.id,inputFingerprint:auditInputFingerprint(expandedRow)});
        }
      }
    }
  }
  if(expanded.length>200)fail('expanded rows exceed limit; select fewer cases');
  let result={rows:[],reasoningCalls:0};
  if(expanded.length)result=await runShadow({atlas,dataset:{...dataset,rows:expanded},engines:configured,
    mode,maxReasoningCalls:manifest.maxReasoningCalls});
  const rows=result.rows.map(r=>({...r,...metadata.get(r.rowId),results:r.results.map(x=>{
    const p=profiles.find(p=>p.id===x.engineId);
    return {...x,modelFingerprint:p.modelFingerprint,profileRubricFingerprint:p.rubricFingerprint,
      ...(p.family==='anyjev-decider'?{level:p.level,prior:p.prior,optionOrder:p.optionOrder}: {})};
  })}));
  return {schemaVersion:'theoverify-matched-results-v1',sourceVersion:atlas.sourceVersion,atlasSha256:manifest.atlasSha256,
    manifestFingerprint:digest({schemaVersion:manifest.schemaVersion,atlasSha256:manifest.atlasSha256,caseIds:manifest.caseIds,
      profiles,maxReasoningCalls:manifest.maxReasoningCalls}),mode,datasetKind:dataset?.kind??null,
    reviewStatus:'draft_unreviewed',publicationEligible:false,accuracyEligible:false,profiles,rows,blocked,
    reasoningCalls:result.reasoningCalls,...summarizeMatched(rows,profiles),reviewQueue:makeReviewQueue(rows,blocked)};
}
