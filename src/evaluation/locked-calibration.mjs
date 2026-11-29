import { hashText } from '../reviewed-evidence.mjs';
import { auditInputFingerprint } from './matched-atlas-audit.mjs';
import { TASK_LABELS } from './public-figure-shadow.mjs';

const POSITIVE={source_fidelity:'supported',speaker_attribution:'endorses'};
const NEGATIVE={source_fidelity:'contradicted',speaker_attribution:'rejects'};
const ABSTAIN={source_fidelity:'insufficient',speaker_attribution:'unclear'};
const TASKS=Object.keys(POSITIVE);
const FRAMES=['representative','challenge'];
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{1,119}$/.test(x);
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=2000;
const prob=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&
 new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const fail=x=>{throw new TypeError('Invalid locked calibration: '+x);};
export const fingerprintJSON=x=>hashText(JSON.stringify(x));
const ratio=(n,d)=>d?n/d:null;

function logAdd(a,b){
  if(a===-Infinity)return b;if(b===-Infinity)return a;
  return Math.max(a,b)+Math.log1p(Math.exp(-Math.abs(a-b)));
}
/** One-sided exact binomial upper limit, not a normal approximation. */
export function clopperPearsonUpper(errors,n,alpha=.05){
  if(!Number.isInteger(n)||!Number.isInteger(errors)||n<0||errors<0||errors>n||n>100000||
     !Number.isFinite(alpha)||alpha<=0||alpha>=1)fail('binomial parameters');
  if(!n)return null;
  if(errors===n)return 1;
  if(errors===0)return -Math.expm1(Math.log(alpha)/n);
  function logCDF(p){
    let term=n*Math.log1p(-p),sum=term;
    const logOdds=Math.log(p)-Math.log1p(-p);
    for(let k=1;k<=errors;k++){
      term+=Math.log(n-k+1)-Math.log(k)+logOdds;
      sum=logAdd(sum,term);
    }
    return sum;
  }
  let lo=errors/n,hi=1;
  const target=Math.log(alpha);
  for(let i=0;i<60;i++){
    const mid=(lo+hi)/2;if(mid===lo||mid===hi)break;
    if(logCDF(mid)>target)lo=mid;else hi=mid;
  }
  return hi; // conservative numerical endpoint
}

export function validateProtocol(p){
  if(p?.schemaVersion!=='theoverify-locked-protocol-v1'||!hex(p.goldFingerprint)||!hex(p.corpusFingerprint)||
     !date(p.frozenOn)||!p.tasks||typeof p.tasks!=='object'||Array.isArray(p.tasks)||
     !Object.keys(p.tasks).length||Object.keys(p.tasks).some(k=>!TASKS.includes(k)))fail('protocol');
  for(const [task,c] of Object.entries(p.tasks)){
    if(!id(c?.engineId)||!hex(c.modelFingerprint)||!hex(c.configFingerprint)||!hex(c.rubricFingerprint)||
       !prob(c.minProbability)||!prob(c.minMargin)||!prob(c.minCoverage)||c.minCoverage<=0||
       !prob(c.minSupportedAcceptance)||c.minSupportedAcceptance<=0||
       c.requireEvidenceIds!==true||c.targetFalseAcceptanceRate!==.05||c.confidence!==.95||
       c.minDevelopmentNegatives!==50||c.minLockedNegatives!==100)
      fail('predeclared thresholds and pins for '+task);
  }
  return p;
}

export function validateLockedGold(gold,protocol){
  validateProtocol(protocol);
  if(gold?.schemaVersion!=='theoverify-locked-gold-v1'||gold.kind!=='expert_gold'||
     gold.corpusFingerprint!==protocol.corpusFingerprint||fingerprintJSON(gold)!==protocol.goldFingerprint||
     !Array.isArray(gold.examples)||!gold.examples.length||gold.examples.length>10000)fail('expert gold and exact fingerprint required');
  const seen=new Set(),units=new Set(),familySplits=new Map();
  for(const r of gold.examples){
    if(!id(r?.rowId)||seen.has(r.rowId)||!Object.hasOwn(protocol.tasks,r.task)||
       !TASK_LABELS[r.task].includes(r.expectedLabel)||!['development','locked_test'].includes(r.split)||
       !FRAMES.includes(r.samplingFrame)||!id(r.independentUnitId)||!id(r.sourceFamily)||
       !id(r.propositionFamily)||!id(r.paraphraseFamily)||!id(r.caseId)||!id(r.propositionId)||!id(r.sourceId)||
       !text(r.sourceEdition)||!hex(r.propositionSha256)||!hex(r.inputFingerprint)||
       typeof r.language!=='string'||!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(r.language)||
       r.provenance!=='expert_adjudicated'||!Array.isArray(r.spans)||r.spans.length<1||r.spans.length>8)
      fail('gold example metadata');
    seen.add(r.rowId);
    // One independent sampling unit per task, not one per paraphrase or frame.
    const unit=JSON.stringify([r.task,r.independentUnitId]);
    if(units.has(unit))fail('repeated independent unit');units.add(unit);
    for(const [kind,family] of [['source',r.sourceFamily],['proposition',r.propositionFamily],
        ['paraphrase',r.paraphraseFamily],['unit',r.independentUnitId]]){
      const k=kind+':'+family;
      if(familySplits.has(k)&&familySplits.get(k)!==r.split)fail('family leakage across development and locked test');
      familySplits.set(k,r.split);
    }
    const spanIds=new Set();
    for(const s of r.spans){
      if(!id(s?.id)||spanIds.has(s.id)||!hex(s.sha256)||!text(s.locator)||
         !['public_domain','licensed','permission_granted'].includes(s.rightsStatus)||!text(s.rightsReference))
        fail('span provenance');
      spanIds.add(s.id);
    }
    if(r.task==='speaker_attribution'&&(!Array.isArray(r.contextSpanIds)||!r.contextSpanIds.length||
       new Set(r.contextSpanIds).size!==r.contextSpanIds.length||r.contextSpanIds.some(x=>!spanIds.has(x))))fail('discourse context required');
    if(r.task==='source_fidelity'&&r.contextSpanIds!==undefined&&
       (!Array.isArray(r.contextSpanIds)||r.contextSpanIds.length))fail('unexpected fidelity context');
    if(auditInputFingerprint(r)!==r.inputFingerprint)fail('gold input fingerprint');
    const v=r.review;
    if(v?.status!=='adjudicated'||!Array.isArray(v.reviewers)||v.reviewers.length!==2||
       new Set(v.reviewers.map(x=>x?.id)).size!==2||!id(v.adjudicatorId)||
       !date(v.adjudicatedOn)||v.adjudicatedOn>protocol.frozenOn||!text(v.rationale)||
       v.reviewers.some(x=>!id(x?.id)||!text(x.qualification)||!date(x.reviewedOn)||x.reviewedOn>v.adjudicatedOn||
         x.sourceChecked!==true||!TASK_LABELS[r.task].includes(x.label)))
      fail('two independent qualified source reviews and adjudication required');
  }
  return gold;
}

function validatePrediction(p,row,config){
  if(p.inputFingerprint!==row.inputFingerprint||p.task!==row.task||p.engineId!==config.engineId||
     p.modelFingerprint!==config.modelFingerprint||p.configFingerprint!==config.configFingerprint||
     p.rubricFingerprint!==config.rubricFingerprint||!['ok','provider_error','not_run'].includes(p.status))
    fail('prediction identity or profile drift');
  if(p.status!=='ok'){
    if(['verdict','probabilities','evidenceIds'].some(k=>Object.hasOwn(p,k)))fail('failed result carries verdict');
    return;
  }
  const labels=TASK_LABELS[row.task],q=p.probabilities;
  if(!labels.includes(p.verdict)||!Array.isArray(p.evidenceIds)||new Set(p.evidenceIds).size!==p.evidenceIds.length||
     p.evidenceIds.some(id=>!row.spans.some(s=>s.id===id)))fail('verdict or citation');
  if(q!==null&&(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).length!==labels.length||
      labels.some(k=>!Object.hasOwn(q,k)||!prob(q[k]))||
      Math.abs(labels.reduce((n,k)=>n+q[k],0)-1)>.01||q[p.verdict]+1e-6<Math.max(...labels.map(k=>q[k]))))
    fail('prediction distribution');
}
function route(p,config,task){
  if(!p)return 'missing';
  if(p.status!=='ok')return p.status;
  if(p.probabilities===null)return 'unscored';
  const q=p.probabilities,sorted=Object.values(q).sort((a,b)=>b-a);
  // A tie is never a simulated automatic decision.
  if(p.verdict===ABSTAIN[task]||!p.evidenceIds.length||
     q[p.verdict]<config.minProbability||sorted[0]-sorted[1]<config.minMargin||
     sorted[0]-sorted[1]<=1e-6)return 'abstained';
  return 'accepted';
}
function metrics(rows,dev,config,task,byLanguage=false){
  const positive=POSITIVE[task],negative=NEGATIVE[task];
  const positives=rows.filter(x=>x.gold.expectedLabel===positive);
  const negatives=rows.filter(x=>x.gold.expectedLabel!==positive);
  const accepted=rows.filter(x=>x.route==='accepted');
  const acceptedPositive=accepted.filter(x=>x.prediction.verdict===positive);
  const falseAccept=acceptedPositive.filter(x=>x.gold.expectedLabel!==positive).length;
  const falseReject=accepted.filter(x=>x.gold.expectedLabel===positive&&x.prediction.verdict===negative).length;
  const correctAccept=acceptedPositive.filter(x=>x.gold.expectedLabel===positive).length;
  const wrong=accepted.filter(x=>x.prediction.verdict!==x.gold.expectedLabel).length;
  const unresolved=x=>['missing','provider_error','not_run'].includes(x.route);
  const unknown=rows.filter(unresolved).length,unknownNeg=negatives.filter(unresolved).length;
  const counts=Object.fromEntries(['accepted','abstained','unscored','provider_error','not_run','missing'].map(k=>[k,rows.filter(x=>x.route===k).length]));
  const upper=clopperPearsonUpper(falseAccept,negatives.length);
  const worstUpper=clopperPearsonUpper(falseAccept+unknownNeg,negatives.length);
  const coverage=ratio(accepted.length,rows.length),supportedAcceptance=ratio(correctAccept,positives.length);
  const devNeg=dev.filter(x=>x.expectedLabel!==positive).length;
  const blockers=[];
  if(devNeg<config.minDevelopmentNegatives)blockers.push('insufficient_development_negatives');
  if(negatives.length<config.minLockedNegatives)blockers.push('insufficient_locked_negatives');
  if(unknown)blockers.push('unresolved_predictions');
  if(upper===null||upper>=config.targetFalseAcceptanceRate)blockers.push('upper_bound_not_below_target');
  if(coverage===null||coverage<config.minCoverage)blockers.push('insufficient_coverage');
  if(supportedAcceptance===null||supportedAcceptance<config.minSupportedAcceptance)blockers.push('insufficient_supported_acceptance');
  if(byLanguage)blockers.push('descriptive_language_subgroup_only');
  return {developmentNegatives:devNeg,lockedExamples:rows.length,truePositives:positives.length,trueNegatives:negatives.length,
    routes:counts,unresolved:unknown,unresolvedNegatives:unknownNeg,falseAcceptances:falseAccept,
    observedFalseAcceptanceRate:ratio(falseAccept,negatives.length),upper95:upper,
    worstCaseFalseAcceptanceRate:ratio(falseAccept+unknownNeg,negatives.length),worstCaseUpper95:worstUpper,
    falseContradictionsOrRejections:falseReject,falseContradictionOrRejectionRate:ratio(falseReject,positives.length),
    acceptedPositive:acceptedPositive.length,positiveAcceptedSetError:ratio(falseAccept,acceptedPositive.length),
    acceptedErrors:wrong,selectiveRisk:ratio(wrong,accepted.length),coverage,supportedAcceptance,
    meetsPredeclaredStatisticalGate:blockers.length===0,blockers};
}

/** No tuning on locked labels; only an externally registered protocol can be scored. */
export function evaluateLocked({gold,protocol,predictions,expectedProtocolFingerprint}){
  validateProtocol(protocol);
  const protocolFingerprint=fingerprintJSON(protocol);
  if(!hex(expectedProtocolFingerprint)||protocolFingerprint!==expectedProtocolFingerprint)fail('frozen protocol fingerprint');
  validateLockedGold(gold,protocol);
  if(predictions?.schemaVersion!=='theoverify-locked-predictions-v1'||
     predictions.protocolFingerprint!==protocolFingerprint||predictions.corpusFingerprint!==protocol.corpusFingerprint||
     !Array.isArray(predictions.records)||predictions.records.length>gold.examples.length)fail('prediction artifact');
  const locked=gold.examples.filter(r=>r.split==='locked_test'),byId=new Map(locked.map(r=>[r.rowId,r])),found=new Map();
  for(const p of predictions.records){
    const row=byId.get(p?.rowId);
    if(!row||found.has(p.rowId))fail('unknown, development or duplicate prediction');
    validatePrediction(p,row,protocol.tasks[row.task]);found.set(p.rowId,p);
  }
  const routed=locked.map(g=>({gold:g,prediction:found.get(g.rowId),route:route(found.get(g.rowId),protocol.tasks[g.task],g.task)}));
  const groups=[];
  for(const [task,config] of Object.entries(protocol.tasks))for(const samplingFrame of FRAMES){
    const dev=gold.examples.filter(r=>r.split==='development'&&r.task===task&&r.samplingFrame===samplingFrame);
    const rows=routed.filter(r=>r.gold.task===task&&r.gold.samplingFrame===samplingFrame);
    const languages=[...new Set([...dev.map(r=>r.language),...rows.map(r=>r.gold.language)])].sort();
    groups.push({task,samplingFrame,...metrics(rows,dev,config,task),
      languages:languages.map(language=>({language,...metrics(rows.filter(r=>r.gold.language===language),dev.filter(r=>r.language===language),config,task,true)}))});
  }
  return {schemaVersion:'theoverify-locked-calibration-results-v1',protocolFingerprint,goldFingerprint:protocol.goldFingerprint,
    corpusFingerprint:protocol.corpusFingerprint,reviewStatus:'research_only',publicationEligible:false,
    confidence:.95,targetFalseAcceptanceRate:.05,groups,
    limitations:['independent_sampling_units_assumed_not_proven','gold_review_metadata_not_identity_authentication',
      'challenge_frame_not_population_prevalence','threshold_and_model_freeze_requires_external_custody',
      'statistical_gate_never_replaces_human_source_review']};
}
