import { SCHEMA, METHOD, JEV_REVISION, digest, hash, isHash, invariant, isObject,
  validateRequest, jobsFor, review, verifierInput } from './contract.mjs';
import { localChecks } from './local.mjs';
import { normalizeResult, fixtureProvenance, liveProvenance } from './verify.mjs';
import { humanReviewOverlay } from './human-review.mjs';

const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const keys = (obj, names) => isObject(obj) && Object.keys(obj).length === names.length &&
  names.every(k => Object.hasOwn(obj,k));
const fail = condition => invariant(condition, 'invalid fidelity report');
export function validateReport(r) {
  fail(keys(r, ['schema_version','request','request_hash','method','source_registry','semantic_mode',
    'provenance','execution','review','release_blocked','confessional_comparison','segments']));
  validateRequest(r.request);
  fail(r.schema_version === SCHEMA && r.request_hash === digest(r.request) && r.method === METHOD &&
    keys(r.source_registry,['version','fingerprint']) &&
    typeof r.source_registry.version === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(r.source_registry.version) &&
    (r.source_registry.fingerprint === null || isHash(r.source_registry.fingerprint)) &&
    ['not_requested','offline_fixture','live','unavailable'].includes(r.semantic_mode) &&
    equal(r.review,review()) && r.release_blocked === true && r.confessional_comparison === null);
  const mode = r.semantic_mode;
  if (mode === 'live') {
    const p = r.provenance;
    fail(isObject(p) && equal(p, liveProvenance({backend:p.backend, model:p.model,
      rubricFingerprint:p.rubric_fingerprint, buildFingerprint:p.checkpoint_fingerprint})) &&
      p.dependency_revision === (p.backend === 'jev' ? JEV_REVISION : null));
  } else fail(equal(r.provenance, mode === 'offline_fixture' ? fixtureProvenance() : null));
  fail(keys(r.execution,['attempts','latency_ms','actual_cost_usd']) &&
    Number.isSafeInteger(r.execution.attempts) && r.execution.attempts >= 0 && r.execution.attempts <= 60 &&
    (mode === 'live' ? Number.isSafeInteger(r.execution.latency_ms) && r.execution.latency_ms >= 0 :
      r.execution.attempts === 0 && r.execution.latency_ms === null) &&
    r.execution.actual_cost_usd === null &&
    Array.isArray(r.segments) && r.segments.length === r.request.segments.length);
  for (let i=0; i<r.segments.length; i++) {
    const s = r.request.segments[i], row = r.segments[i], local = localChecks(r.request,s);
    fail(keys(row,['segment_id','local','semantic','review','release_blocked','confessional_comparison']) &&
      row.segment_id === s.segment_id && equal(row.local,local) && equal(row.review,review()) &&
      row.release_blocked === true && row.confessional_comparison === null && Array.isArray(row.semantic));
    const jobs = local.abstention || mode === 'not_requested' ? [] : jobsFor(s);
    fail(jobs.length === row.semantic.length);
    for (let j=0;j<jobs.length;j++) {
      const job=jobs[j], finding=row.semantic[j];
      fail(isObject(finding) && equal(finding.review, review()) &&
        Object.keys(job).every(k => equal(job[k],finding[k])) &&
        finding.request_hash === digest(verifierInput(job)));
      if (finding.execution === 'unavailable') {
        fail(keys(finding,[...Object.keys(job),'execution','verdict','attributed_evidence','probabilities',
          'confidence','uncertainty','review','request_hash','response_hash']) &&
          finding.verdict === null && equal(finding.attributed_evidence,[]) &&
          finding.probabilities === null && finding.confidence === null && finding.response_hash === null &&
          ['Live execution blocked; no semantic verdict.',
            'Invalid or unattributed provider result; no semantic verdict.',
            'Provider unavailable, budget blocked, or malformed batch; no semantic verdict.'].includes(finding.uncertainty));
      } else {
        fail(finding.execution === mode && ['live','offline_fixture'].includes(mode) &&
          (mode !== 'live' || r.execution.attempts > 0) && Array.isArray(finding.attributed_evidence));
        const result = { claim: job.claim.text, verdict: finding.verdict,
          evidenceIds: finding.attributed_evidence.map(e=>e.id),
          probabilities: finding.probabilities ?? undefined, confidence: finding.confidence ?? undefined,
          provider: mode === 'live' ? r.provenance.backend : 'fixture',
          model: r.provenance.model, rubricFingerprint: r.provenance.rubric_fingerprint };
        fail(equal(finding,normalizeResult(job,result,mode,r.provenance)));
      }
    }
  }
  return r;
}

// Kept self-contained: this function is serialized as executable static code,
// never constructed from imported text. All untrusted fields use textContent.
function render() {
  'use strict';
  const root = document.getElementById('report');
  const { report: data, reviewOverlay } = JSON.parse(document.getElementById('report-data').textContent);
  function element(tag,text,parent,cls) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (cls) el.className = cls;
    if (parent) parent.append(el);
    return el;
  }
  function field(label,value,parent) {
    element('strong',label,parent);
    element('p',value,parent,'value');
  }
  function showSpan(parent,label,s) {
    element('p',label+' ['+s.start+', '+s.end+'): '+s.text,parent,'excerpt');
  }
  function title(parent, text) { element('h3',text,parent); }
  element('h1','Translation fidelity comparison',root);
  element('p','Research diagnostics only. English back-translation does not validate target-language meaning or pronunciation. No theological truth or membership verdict.',root,'notice');
  element('p','Source registry: '+data.source_registry.version+' | method: '+data.method,root);
  element('p','Registry fingerprint: '+(data.source_registry.fingerprint ?? 'not recorded')+' | request SHA-256: '+data.request_hash,root,'mono');
  element('p','Requested semantic mode: '+data.semantic_mode+' | attempts: '+data.execution.attempts+
    ' | latency: '+(data.execution.latency_ms === null ? 'not measured' : data.execution.latency_ms+' ms')+
    ' | actual cost: not reported',root);
  if(data.provenance) {
    const p=data.provenance;
    element('p','Backend: '+p.backend+' | resolved model: '+(p.model ?? 'not applicable'),root);
    element('p','Model identity fingerprint: '+(p.model_fingerprint ?? '—')+' | rubric: '+(p.rubric_fingerprint ?? '—')+
      ' | build checkpoint: '+(p.checkpoint_fingerprint ?? '—')+' | dependency revision: '+(p.dependency_revision ?? '—'),root,'mono');
  }
  element('p','Provider provenance is recorded, not cryptographically authenticated by this offline viewer. Mock fixtures are not gold or live observations.',root,'notice');
  element('p','Human review: draft_unreviewed until independent native and theological checks. reviewed requires two editor-trusted, signed, hash-bound attestations. This viewer does not authenticate human qualifications or grant release approval. Release blocked.',root,'notice');
  const nav=element('nav',undefined,root);
  const label=element('label','Jump to segment ',nav);
  const select=element('select',undefined,label);
  const sections=element('div',undefined,root);
  const articles=[];
  for(let i=0;i<data.segments.length;i++) {
    const row=data.segments[i],s=data.request.segments[i];
    const human=Object.hasOwn(reviewOverlay,s.segment_id)?reviewOverlay[s.segment_id]:row.review;
    const opt=element('option',s.segment_id+' · '+s.control,select); opt.value=String(i);
    const article=element('article',undefined,sections); articles.push(article);
    element('h2',s.segment_id+' · '+s.start_ms+'–'+s.end_ms+' ms',article);
    element('p',s.control==='injected_fault'?'DELIBERATELY INJECTED FAULT — not actual translation output':
      s.control==='faithful_control'?'Faithful control (non-gold)':'Actual input — not reviewed',article,'notice');
    element('p','Rights: '+data.request.rights+' | Human review: '+human.status+' | Native: '+human.native+
      ' | Theology: '+human.theology+' | Release blocked',article);
    const textGrid=element('div',undefined,article,'columns');
    const source=element('section',undefined,textGrid); field('Source English',s.source,source);
    const target=element('section',undefined,textGrid); const targetLabel=element('strong','Target '+data.request.locale,target);
    const targetText=element('p',s.target,target,'value'); targetText.dir='auto'; targetText.lang=data.request.locale;
    const back=element('section',undefined,textGrid); field('Independent English back-translation (diagnostic only)',s.back_translation ?? 'Missing',back);
    element('p',Object.entries(s.hashes).map(([k,v])=>k+': '+(v??'missing')).join(' | '),article,'mono');
    const comparison=element('div',undefined,article,'comparison');
    const left=element('section',undefined,comparison);
    title(left,'Deterministic local checks');
    element('p',row.local.status==='no_diagnostic_finding'?'No automated finding — not verified correct':row.local.status,left);
    for(const f of row.local.findings) {
      const box=element('div',undefined,left,'finding');
      field(f.code+' · '+f.severity,f.rationale,box);
      for(const x of f.source_spans) showSpan(box,'Source',x);
      for(const x of f.back_spans) showSpan(box,'Back-translation',x);
      if(!f.source_spans.length || !f.back_spans.length) element('p','One or more linked spans absent.',box);
    }
    const right=element('section',undefined,comparison);
    title(right,'Evidence-grounded semantic judgments');
    if(!row.semantic.length) element('p',row.local.abstention?'Abstained — no semantic verification':'Not requested — no semantic verification',right);
    for(const f of row.semantic) {
      const box=element('div',undefined,right,'finding');
      const execution=f.execution==='live'?'Recorded live '+(data.provenance?.backend==='jev'?'Jev':(data.provenance?.backend??'provider')):f.execution==='offline_fixture'?'Offline fixture (mock)':'Unavailable — no semantic verdict';
      element('strong',f.direction+' · '+execution,box);
      const verdict=f.verdict===null?'Not evaluated':f.verdict[0].toUpperCase()+f.verdict.slice(1);
      element('p',verdict,box,'verdict '+(f.verdict??'unavailable'));
      showSpan(box,'Claim ('+f.claim_field+')',f.claim);
      for(const x of f.attributed_evidence) showSpan(box,
        (f.verdict==='supported'?'Supporting':f.verdict==='contradicted'?'Contradicting':'Relevant, not decisive')+' evidence '+x.id+' ('+x.field+')',x);
      if(!f.attributed_evidence.length) element('p','No decisive linked evidence.',box);
      for(const x of f.evidence) showSpan(box,'Supplied evidence '+x.id+' ('+x.field+')',x);
      element('p',f.uncertainty,box);
      element('p',f.probabilities===null?'Probabilities not supplied':Object.entries(f.probabilities).map(([k,v])=>k+': '+v).join(' | '),box);
      element('p','Provider confidence: '+(f.confidence??'not supplied')+' | Automated finding: '+f.review.status+' | Human review: '+human.status,box);
      element('p','Request: '+f.request_hash+' | Response: '+(f.response_hash??'none'),box,'mono');
    }
    element('p','Confessional comparison: not assessed (separate from translation fidelity).',article);
  }
  function jump() { articles[Number(select.value)]?.scrollIntoView({block:'start'}); }
  select.addEventListener('change',jump);
  const clear=element('button','Clear preview',nav);
  clear.addEventListener('click',()=>{ document.getElementById('report-data').textContent=''; root.replaceChildren();
    element('p','Preview cleared. Close the tab and remove any explicitly saved report file as needed.',root); });
}
const CSS = 'body{font:16px/1.55 system-ui,sans-serif;background:#f5f6f8;color:#202938;margin:0}main{max-width:1100px;margin:auto;padding:24px}h1,h2,h3{line-height:1.25}article{background:white;border:1px solid #cbd5e1;border-radius:12px;margin:20px 0;padding:20px;scroll-margin-top:16px}nav{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.columns,.comparison{display:grid;gap:16px}.columns{grid-template-columns:repeat(3,minmax(0,1fr))}.comparison{grid-template-columns:repeat(2,minmax(0,1fr))}.columns section,.comparison section{background:#f8fafc;border:1px solid #dce2ea;border-radius:8px;padding:14px;min-width:0}.notice{border-left:4px solid #64748b;padding:8px 12px;background:#e8edf3}.finding{background:white;border:1px solid #dce2ea;border-radius:6px;padding:12px;margin:12px 0}.value,.excerpt{white-space:pre-wrap;overflow-wrap:anywhere}.excerpt{background:#eef2f6;padding:8px}.mono{font:12px/1.5 ui-monospace,monospace;overflow-wrap:anywhere}.verdict{font-weight:700}.supported{color:#166534}.contradicted{color:#991b1b}.insufficient,.unavailable{color:#854d0e}button,select{font:inherit;padding:6px} @media(max-width:760px){.columns,.comparison{grid-template-columns:1fr}}';
export function portableHtml(report, reviewInputs) {
  validateReport(report);
  const reviewOverlay=humanReviewOverlay(report,reviewInputs);
  const payload = JSON.stringify({report,reviewOverlay}).replace(/[<>&\u2028\u2029]/gu, c =>
    '\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const script = '('+render.toString()+')();';
  const scriptHash = Buffer.from(hash(script),'hex').toString('base64');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta name="referrer" content="no-referrer">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-'+scriptHash+
    '\'; style-src \'unsafe-inline\'; connect-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>TheoVerify — Offline fidelity comparison</title><style>'+CSS+'</style></head>'+
    '<body><main id="report"></main><script id="report-data" type="application/json">'+payload+
    '</script><script>'+script+'</script></body></html>\n';
}
