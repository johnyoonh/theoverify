import { hashText,atlasFingerprint,locateProposition } from '../reviewed-evidence.mjs';
import { validateAttributionBasis } from './local-speaker-attribution.mjs';
export const TASK_LABELS=Object.freeze({
  source_fidelity:Object.freeze(['supported','contradicted','insufficient']),
  speaker_attribution:Object.freeze(['endorses','rejects','reports','unclear']),
});
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const nonempty=x=>typeof x==='string'&&x.trim().length>0&&x.length<=32000;
const key=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{1,119}$/.test(x);
const error=x=>{throw new TypeError('Invalid shadow input: '+x);};
const rights=new Set(['public_domain','licensed','permission_granted']);
function validate(dataset,atlas) {
  if(dataset?.schemaVersion!=='theoverify-shadow-v1'||!['synthetic_fixture','public_research'].includes(dataset.kind)||
      dataset.sourceVersion!==atlas.sourceVersion||dataset.atlasSha256!==atlasFingerprint(atlas)||
      !Array.isArray(dataset.rows)||dataset.rows.length<1||dataset.rows.length>200) error('schema or corpus fingerprint');
  const seen=new Set();
  for(const row of dataset.rows){
    if(!key(row?.id)||seen.has(row.id)||!Object.hasOwn(TASK_LABELS,row.task)) error('duplicate/invalid row or task');
    seen.add(row.id);
    const {c,p,s}=locateProposition(atlas,row);
    if(!Array.isArray(row.spans)||row.spans.length<1||row.spans.length>8) error('source spans required');
    if(s.accessStatus!=='opened'||p.evidenceKind==='insufficient') error('source access incomplete');
    const ids=new Set();
    for(const span of row.spans){
      if(!key(span?.id)||ids.has(span.id)||span.sourceId!==s.id||span.sourceEdition!==s.edition||
          !nonempty(span.locator)||!nonempty(span.text)||!hex(span.sha256)||span.sha256!==hashText(span.text)||
          !nonempty(span.rightsReference)||
          (dataset.kind==='public_research'?!rights.has(span.rightsStatus):span.rightsStatus!=='synthetic'))
        error('span identity, rights or checksum');
      ids.add(span.id);
    }
    if(row.task==='speaker_attribution'){
      const f=atlas.figures.find(x=>x.id===c.figureId);
      if(s.attribution!=='personal'||s.sourceType!=='individual_primary'||!f||s.author!==f.name||
          row.speaker!==f.name||!Array.isArray(row.contextSpanIds)||!row.contextSpanIds.length||
          new Set(row.contextSpanIds).size!==row.contextSpanIds.length||row.contextSpanIds.some(id=>!ids.has(id)))
        error('speaker and hash-checked discourse context required');
    }
    if(JSON.stringify(row.spans.map(s=>({id:s.id,text:s.text}))).length>32000)
      error('evidence bundle exceeds limit; not truncated');
  }
}
function validateResult(result,labels,ids,engine) {
  const probs=result?.probabilities;
  const unscored=engine.tier==='reasoning'&&probs===null;
  if(!labels.includes(result?.verdict)||(!unscored&&(!probs||Object.keys(probs).length!==labels.length||
      labels.some(k=>typeof probs[k]!=='number'||!Number.isFinite(probs[k])||probs[k]<0||probs[k]>1)||
      Math.abs(labels.reduce((n,k)=>n+probs[k],0)-1)>.01||
      probs[result.verdict]+1e-6<Math.max(...labels.map(k=>probs[k]))))||
      !Array.isArray(result.evidenceIds)||new Set(result.evidenceIds).size!==result.evidenceIds.length||
      result.evidenceIds.some(x=>!ids.has(x))||
      (engine.expectedModel&&result.model!==engine.expectedModel)||
      (engine.expectedRubric&&result.rubricFingerprint!==engine.expectedRubric))
    throw new TypeError('Invalid provider response');
  let diagnostics=null;
  if(result.provider==='anyjev-decider'){
    const raw=result.raw,diag=raw?.diagnostics;
    if(!['raw','L0'].includes(raw?.level)||!hex(raw.gatewayFingerprint)||!diag||
       typeof diag.answer_mass!=='number'||!Number.isFinite(diag.answer_mass)||diag.answer_mass<0||diag.answer_mass>1||
       diag.permutations!==(raw.level==='L0'?3:1)||!['none','content_free'].includes(diag.prior_method))
      throw new TypeError('Invalid Decider diagnostics');
    diagnostics={level:raw.level,gatewayFingerprint:raw.gatewayFingerprint,answerMass:diag.answer_mass,
      permutations:diag.permutations,priorMethod:diag.prior_method};
    if(raw.level==='L0'){
      for(const k of ['order_flip_raw','order_flip_l0']){
        if(typeof diag[k]!=='number'||!Number.isFinite(diag[k])||diag[k]<0||diag[k]>1) throw new TypeError('Invalid rotation diagnostics');
        diagnostics[k]=diag[k];
      }
    }
  }
  let attributionRationale;
  if(result.provider==='ollama-local-attribution'){
    if(engine.task!=='speaker_attribution'||!unscored) throw new TypeError('Invalid attribution provider task');
    attributionRationale=validateAttributionBasis(result.verdict,result.rationaleCode,result.evidenceIds);
  }
  const sorted=unscored?[]:labels.map(k=>probs[k]).sort((a,b)=>b-a);
  return {verdict:result.verdict,probabilities:unscored?null:Object.fromEntries(labels.map(k=>[k,probs[k]])),
    evidenceIds:[...result.evidenceIds],margin:unscored?null:sorted[0]-sorted[1],
    confidenceBasis:unscored?'not_reported':'uncalibrated_distribution',diagnostics,
    ...(attributionRationale?{rationaleCode:attributionRationale}:{}),
    resolvedModel:typeof result.model==='string'?result.model:null,
    rubricFingerprint:typeof result.rubricFingerprint==='string'?result.rubricFingerprint:null};
}

/** Explicitly invoked offline research runner; the injected engines own their actual egress.
 * No default model, file I/O, publication, policy enforcement, or human-review promotion.
 */
export async function runShadow({atlas,dataset,engines=[],mode='plan',reviewMargin=.15,reviewAnswerMass=.05,maxReasoningCalls=0}){
  validate(dataset,atlas);
  if(!['plan','mock','local'].includes(mode)||!Number.isFinite(reviewMargin)||reviewMargin<0||reviewMargin>1||
     !Number.isFinite(reviewAnswerMass)||reviewAnswerMass<0||reviewAnswerMass>1||
     !Array.isArray(engines)||engines.length>8||!Number.isInteger(maxReasoningCalls)||
     maxReasoningCalls<0||maxReasoningCalls>200) error('run settings');
  if(mode==='mock'&&dataset.kind!=='synthetic_fixture') error('mock is for synthetic fixtures only');
  if(mode==='local'&&dataset.kind!=='public_research') error('local run requires rights-cleared public research');
  const engineIds=new Set();
  for(const e of engines){
    if(!key(e?.id)||engineIds.has(e.id)||!Object.hasOwn(TASK_LABELS,e.task)||!hex(e.configFingerprint)||
       typeof e.verify!=='function'||!['baseline','reasoning'].includes(e.tier??'baseline')||
       (mode!=='plan'&&e.kind!==mode)) error('engine identity or execution mode');
    engineIds.add(e.id);
  }
  const rows=[];
  let reasoningCalls=0;
  for(const row of dataset.rows){
    const {p}=locateProposition(atlas,row);
    const applicable=engines.filter(e=>e.task===row.task);
    const results=[];
    const reasons=['independent_human_review_required'];
    if(row.task==='speaker_attribution') reasons.push('discourse_attribution_review');
    const evidence=row.spans.map(s=>({id:s.id,text:s.text}));
    const input=row.task==='source_fidelity'?{claim:p.text,evidence}:
      {claim:p.text,speaker:row.speaker,contextSpanIds:[...row.contextSpanIds],
        context:row.contextSpanIds.map(id=>evidence.find(e=>e.id===id).text).join('\n\n'),evidence};
    async function invoke(e){
      const tier=e.tier??'baseline',meta={engineId:e.id,configFingerprint:e.configFingerprint,tier};
      if(mode==='plan'){results.push({...meta,status:'not_run'});return;}
      try{
        const result=await e.verify(structuredClone(input));
        results.push({...meta,status:'ok',...validateResult(result,TASK_LABELS[row.task],new Set(evidence.map(x=>x.id)),e)});
      }catch{
        results.push({...meta,status:'provider_error'});
      }
    }
    function collectReasons(){
      const good=results.filter(r=>r.status==='ok');
      if(good.length<2) reasons.push('insufficient_cross_engine_comparison');
      if(results.some(r=>r.status==='provider_error')) reasons.push('provider_error');
      if(new Set(good.map(r=>r.verdict)).size>1) reasons.push('engine_disagreement');
      if(good.some(r=>r.margin!==null&&r.margin<reviewMargin)) reasons.push('low_margin');
      if(good.some(r=>r.diagnostics&&r.diagnostics.answerMass<reviewAnswerMass)) reasons.push('low_answer_mass');
      if(good.some(r=>['insufficient','unclear'].includes(r.verdict))) reasons.push('uncertain_evidence');
      if(good.some(r=>['supported','contradicted','endorses','rejects','reports'].includes(r.verdict)&&!r.evidenceIds.length))
        reasons.push('missing_passage_attribution');
    }
    for(const e of applicable.filter(e=>e.tier!=='reasoning')) await invoke(e);
    collectReasons();
    // A reasoning call can never change the publication route. Count failed attempts too.
    const escalate=reasons.length>1;
    for(const e of applicable.filter(e=>e.tier==='reasoning')){
      const meta={engineId:e.id,configFingerprint:e.configFingerprint,tier:'reasoning'};
      if(mode==='plan'){results.push({...meta,status:'not_run'});continue;}
      if(!escalate){results.push({...meta,status:'not_needed'});continue;}
      if(reasoningCalls>=maxReasoningCalls){results.push({...meta,status:'budget_exhausted'});reasons.push('reasoning_budget_exhausted');continue;}
      reasoningCalls++;
      await invoke(e);
    }
    collectReasons();
    rows.push({rowId:row.id,caseId:row.caseId,propositionId:row.propositionId,sourceId:row.sourceId,
      task:row.task,sourceEdition:row.sourceEdition,propositionSha256:row.propositionSha256,
      spans:row.spans.map(s=>({id:s.id,sha256:s.sha256,locator:s.locator})),
      reviewStatus:'draft_unreviewed',publicationEligible:false,route:'human_review',reasons:[...new Set(reasons)],results});
  }
  return {schemaVersion:'theoverify-shadow-results-v1',sourceVersion:dataset.sourceVersion,
    atlasSha256:dataset.atlasSha256,mode,datasetKind:dataset.kind,metricsEligible:false,reasoningCalls,maxReasoningCalls,reviewMargin,reviewAnswerMass,
    reviewStatus:'draft_unreviewed',publicationEligible:false,rows};
}
