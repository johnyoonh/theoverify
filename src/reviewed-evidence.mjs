import { createHash } from 'node:crypto';

// Shared v1 contract. Keep the research and site implementations identical.
export const hashText = text => createHash('sha256').update(text,'utf8').digest('hex');
export const atlasFingerprint = atlas => hashText(JSON.stringify(atlas,null,2)+'\n');
const hex = value => typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const id = value => typeof value==='string' && /^[a-z0-9][a-z0-9_-]{1,119}$/.test(value);
const nonempty = value => typeof value==='string' && value.trim().length>0 && value.length<=2000;
const date = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const fail = message => { throw new TypeError('Invalid reviewed evidence: '+message); };
function exact(obj,keys) {
  return obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
}

export function locateProposition(atlas,record) {
  const c=atlas.cases.find(x=>x.id===record.caseId);
  const p=c?.propositions.find(x=>x.id===record.propositionId);
  const s=atlas.sources.find(x=>x.id===record.sourceId);
  if(!c||!p||!s||p.sourceId!==s.id) fail('unknown or mismatched case/proposition/source');
  if(record.sourceEdition!==s.edition || record.propositionLocator!==p.locator ||
      record.propositionSha256!==hashText(p.text)) fail('stale edition, locator or proposition');
  return {c,p,s};
}

/** Structural editorial gate, NOT authentication of reviewer identity or source text. */
export function validateReviewedArtifact(artifact,atlas) {
  if(!exact(artifact,['schemaVersion','sourceVersion','atlasSha256','records']) ||
      artifact.schemaVersion!=='theoverify-reviewed-evidence-v1' ||
      artifact.sourceVersion!==atlas.sourceVersion || artifact.atlasSha256!==atlasFingerprint(atlas) ||
      !Array.isArray(artifact.records) || artifact.records.length>atlas.cases.reduce((n,c)=>n+c.propositions.length*2,0))
    fail('artifact schema or atlas fingerprint mismatch');
  const seen=new Set();
  for(const r of artifact.records) {
    if(!exact(r,['caseId','propositionId','sourceId','sourceEdition','propositionLocator','propositionSha256',
      'spanLocator','spanSha256','task','finding','reviewStatus','reviewers','adjudication']) ||
      !id(r.caseId)||!id(r.propositionId)||!id(r.sourceId)||!nonempty(r.sourceEdition)||
      !nonempty(r.propositionLocator)||!hex(r.propositionSha256)||!nonempty(r.spanLocator)||!hex(r.spanSha256)||
      r.reviewStatus!=='reviewed') fail('invalid or unreviewed record');
    const {c,p,s}=locateProposition(atlas,r);
    if(s.accessStatus!=='opened' || p.evidenceKind==='insufficient') fail('source access or evidence gap remains');
    if(r.task==='source_fidelity') {
      // Non-support belongs in the private correction queue; do not publish a
      // reviewed badge beside an unchanged, unsupported editorial proposition.
      if(r.finding!=='supported') fail('non-support requires editorial correction');
    } else if(r.task==='speaker_attribution') {
      const f=atlas.figures.find(x=>x.id===c.figureId);
      if(r.finding!=='endorses' || s.attribution!=='personal' || s.sourceType!=='individual_primary' ||
          !f || s.author!==f.name) fail('personal attribution not established');
    } else fail('unknown task');
    const key=r.caseId+':'+r.propositionId+':'+r.task;
    if(seen.has(key)) fail('duplicate finding');
    seen.add(key);
    if(!Array.isArray(r.reviewers)||r.reviewers.length!==2||
       new Set(r.reviewers.map(x=>x?.id)).size!==2||
       r.reviewers.some(x=>!exact(x,['id','qualification','reviewedOn','sourceChecked','finding'])||
         !id(x.id)||!nonempty(x.qualification)||!date(x.reviewedOn)||x.sourceChecked!==true||x.finding!==r.finding))
      fail('two independent agreeing human source reviews required');
    const a=r.adjudication;
    if(!exact(a,['status','reviewedOn','editorId'])||a.status!=='resolved'||!date(a.reviewedOn)||
       !id(a.editorId)||r.reviewers.some(x=>x.reviewedOn>a.reviewedOn))
      fail('resolved editorial adjudication required');
  }
  return artifact;
}

/** Minimize reviewer metadata in public output; no raw passages, IDs of reviewers or probabilities. */
export function publicReviewedFindings(artifact,atlas) {
  validateReviewedArtifact(artifact,atlas);
  return artifact.records.map(r=>({caseId:r.caseId,propositionId:r.propositionId,sourceId:r.sourceId,
    task:r.task,finding:r.finding,spanLocator:r.spanLocator,spanSha256:r.spanSha256,
    reviewedOn:r.adjudication.reviewedOn,reviewerCount:r.reviewers.length}));
}
