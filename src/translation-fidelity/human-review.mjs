import { createPublicKey, verify } from 'node:crypto';
import { digest, hash, invariant, isObject } from './contract.mjs';

export const REVIEW_SCHEMA = 'theoverify.human-review.v1';
const roles = ['native','theology'];
const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x);
const validDate = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const keys = (x,names) => isObject(x) && Object.keys(x).length===names.length &&
  names.every(k=>Object.hasOwn(x,k));
const fail = ok => invariant(ok,'invalid independent human review attestations or trust configuration');

// Canonical signed payload. Bind the complete report, not just one text hash:
// source edition, content, diagnostic/semantic results and provenance all matter.
export function attestationMessage(a) {
  return Buffer.from(JSON.stringify([REVIEW_SCHEMA,a.report_hash,a.segment_id,a.role,
    a.reviewer_id,a.reviewed_on,a.source_checked,a.decision]),'utf8');
}

// Trust list must come from the responsible human editor, NOT the report or
// model. Signatures show possession of a trusted key; do not establish actual
// identity, qualifications, independence, or correctness without editorial checks.
export function humanReviewOverlay(report,{attestations,trust}={}) {
  if (attestations===undefined && trust===undefined) return {};
  fail(keys(attestations,['schema_version','attestations']) && attestations.schema_version===REVIEW_SCHEMA &&
    Array.isArray(attestations.attestations) && attestations.attestations.length<=report.segments.length*2);
  fail(keys(trust,['schema_version','reviewers']) && trust.schema_version===REVIEW_SCHEMA &&
    Array.isArray(trust.reviewers) && trust.reviewers.length<=60);
  const reviewers=new Map(), keyIds=new Set();
  for(const t of trust.reviewers) {
    fail(keys(t,['reviewer_id','role','qualification','public_key_pem','editor_verified']) &&
      id(t.reviewer_id) && !reviewers.has(t.reviewer_id) && roles.includes(t.role) &&
      typeof t.qualification==='string' && t.qualification.trim().length>0 && t.qualification.length<=500 &&
      typeof t.public_key_pem==='string' && t.public_key_pem.length<=1024 && t.editor_verified===true);
    const key=createPublicKey(t.public_key_pem);
    fail(key.asymmetricKeyType==='ed25519');
    const keyId=hash(key.export({type:'spki',format:'pem'}));
    fail(!keyIds.has(keyId)); keyIds.add(keyId);
    reviewers.set(t.reviewer_id,{role:t.role,key,keyId});
  }
  const reportHash=digest(report), seen=new Map(), segmentIds=new Set(report.segments.map(s=>s.segment_id));
  for(const a of attestations.attestations) {
    fail(keys(a,['report_hash','segment_id','role','reviewer_id','reviewed_on','source_checked','decision','signature']) &&
      a.report_hash===reportHash && segmentIds.has(a.segment_id) && roles.includes(a.role) &&
      id(a.reviewer_id) && validDate(a.reviewed_on) && a.source_checked===true && a.decision==='reviewed' &&
      typeof a.signature==='string' && /^[A-Za-z0-9+/]{86}==$/.test(a.signature));
    const t=reviewers.get(a.reviewer_id);
    fail(t && t.role===a.role);
    const signature=Buffer.from(a.signature,'base64');
    fail(signature.length===64 && signature.toString('base64')===a.signature &&
      verify(null,attestationMessage(a),t.key,signature));
    const pair=seen.get(a.segment_id)??new Map();
    fail(!pair.has(a.role) && ![...pair.values()].includes(a.reviewer_id));
    pair.set(a.role,a.reviewer_id);seen.set(a.segment_id,pair);
  }
  // Only display status; never expose human identities, keys or qualifications.
  // Release remains blocked, irrespective of the supplied reviews.
  return Object.fromEntries([...seen].map(([segment,pair])=>[segment,{
    status:roles.every(r=>pair.has(r))?'reviewed':'draft_unreviewed',
    native:pair.has('native')?'attested':'pending',theology:pair.has('theology')?'attested':'pending'
  }]));
}
