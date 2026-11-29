import { hashText,atlasFingerprint,locateProposition } from '../reviewed-evidence.mjs';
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
          row.speaker!==f.name||!nonempty(row.speakerContext)) error('speaker and discourse context required');
    }
    if(JSON.stringify(row.spans.map(s=>({id:s.id,text:s.text}))).length+(row.speakerContext?.length??0)>32000)
      error('evidence bundle exceeds limit; not truncated');
  }
}
function validateResult(result,labels,ids,engine) {
  const probs=result?.probabilities;
  if(!labels.includes(result?.verdict)||!probs||Object.keys(probs).length!==labels.length||
      labels.some(k=>typeof probs[k]!=='number'||!Number.isFinite(probs[k])||probs[k]<0||probs[k]>1)||
      Math.abs(labels.reduce((n,k)=>n+probs[k],0)-1)>.01||
      probs[result.verdict]+1e-6<Math.max(...labels.map(k=>probs[k]))||
      !Array.isArray(result.evidenceIds)||new Set(result.evidenceIds).size!==result.evidenceIds.length||
      result.evidenceIds.some(x=>!ids.has(x))||
      (engine.expectedModel&&result.model!==engine.expectedModel)||
      (engine.expectedRubric&&result.rubricFingerprint!==engine.expectedRubric))
    throw new TypeError('Invalid provider response');
  const sorted=labels.map(k=>probs[k]).sort((a,b)=>b-a);
  return {verdict:result.verdict,probabilities:Object.fromEntries(labels.map(k=>[k,probs[k]])),
    evidenceIds:[...result.evidenceIds],margin:sorted[0]-sorted[1],
    resolvedModel:typeof result.model==='string'?result.model:null,
    rubricFingerprint:typeof result.rubricFingerprint==='string'?result.rubricFingerprint:null};
}

/** Explicitly invoked offline research runner; the injected engines own their actual egress.
 * No default model, file I/O, publication, policy enforcement, or human-review promotion.
 */
export async function runShadow({atlas,dataset,engines=[],mode='plan',reviewMargin=.15}){
  validate(dataset,atlas);
  if(!['plan','mock','local'].includes(mode)||!Number.isFinite(reviewMargin)||reviewMargin<0||reviewMargin>1||
     !Array.isArray(engines)||engines.length>8) error('run settings');
  if(mode==='mock'&&dataset.kind!=='synthetic_fixture') error('mock is for synthetic fixtures only');
  if(mode==='local'&&dataset.kind!=='public_research') error('local run requires rights-cleared public research');
  const engineIds=new Set();
  for(const e of engines){
    if(!key(e?.id)||engineIds.has(e.id)||!Object.hasOwn(TASK_LABELS,e.task)||!hex(e.configFingerprint)||
       typeof e.verify!=='function'||(mode!=='plan'&&e.kind!==mode)) error('engine identity or execution mode');
    engineIds.add(e.id);
  }
  const rows=[];
  for(const row of dataset.rows){
    const {p}=locateProposition(atlas,row);
    const applicable=engines.filter(e=>e.task===row.task);
    const results=[];
    for(const e of applicable){
      const meta={engineId:e.id,configFingerprint:e.configFingerprint};
      if(mode==='plan'){results.push({...meta,status:'not_run'});continue;}
      const evidence=row.spans.map(s=>({id:s.id,text:s.text}));
      const input=row.task==='source_fidelity'?{claim:p.text,evidence}:
        {claim:p.text,speaker:row.speaker,context:row.speakerContext,evidence};
      try{
        const result=await e.verify(input);
        results.push({...meta,status:'ok',...validateResult(result,TASK_LABELS[row.task],new Set(evidence.map(x=>x.id)),e)});
      }catch{
        // Never include error messages that may contain source text or credentials.
        results.push({...meta,status:'provider_error'});
      }
    }
    const good=results.filter(r=>r.status==='ok');
    const reasons=['independent_human_review_required'];
    if(row.task==='speaker_attribution') reasons.push('discourse_attribution_review');
    if(good.length<2) reasons.push('insufficient_cross_engine_comparison');
    if(results.some(r=>r.status==='provider_error')) reasons.push('provider_error');
    if(new Set(good.map(r=>r.verdict)).size>1) reasons.push('engine_disagreement');
    if(good.some(r=>r.margin<reviewMargin)) reasons.push('low_margin');
    if(good.some(r=>['supported','contradicted','endorses','rejects','reports'].includes(r.verdict)&&!r.evidenceIds.length))
      reasons.push('missing_passage_attribution');
    rows.push({rowId:row.id,caseId:row.caseId,propositionId:row.propositionId,sourceId:row.sourceId,
      task:row.task,sourceEdition:row.sourceEdition,propositionSha256:row.propositionSha256,
      spans:row.spans.map(s=>({id:s.id,sha256:s.sha256,locator:s.locator})),
      reviewStatus:'draft_unreviewed',publicationEligible:false,route:'human_review',reasons,results});
  }
  return {schemaVersion:'theoverify-shadow-results-v1',sourceVersion:dataset.sourceVersion,
    atlasSha256:dataset.atlasSha256,mode,datasetKind:dataset.kind,metricsEligible:false,
    reviewStatus:'draft_unreviewed',publicationEligible:false,rows};
}
