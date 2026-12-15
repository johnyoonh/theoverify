import { hash, invariant } from '../translation-fidelity/contract.mjs';
import { SCHEMA } from './index.mjs';

function render() {
  const root = document.getElementById('report');
  const payload = document.getElementById('report-data');
  const data = JSON.parse(payload.textContent);
  function element(tag, value, parent, cls) {
    const el = document.createElement(tag);
    if (value !== undefined && value !== null) el.textContent = String(value);
    if (cls) el.className = cls;
    parent.appendChild(el);
    return el;
  }
  const field = (label,value,parent) => {
    element('strong',label,parent);
    element('p',value ?? 'Unavailable',parent,'value');
  };
  element('h1','TheoVerify — paste verification',root);
  element('p','Research-only conditional comparison to the selected confession. Speaker labels are unverified; no whole-person judgment.',root,'notice');
  element('p',data.mode === 'live' ? 'Recorded live Jev evidence checks — automated, unreviewed.' :
    'Offline mock / deterministic diagnostics — NON-GOLD, not model accuracy or validated agreement.',root,'notice');
  if (data.fixture_registry) element('p','SYNTHETIC REGISTRY FIXTURE — recorded test signoffs are not actual human review.',root,'notice');
  element('p','Edition: '+data.registry.edition_id+' | Report review: '+data.review_status,root);
  field('Source registry / manifest fingerprints',data.registry.fingerprint+' / '+data.registry.manifest_fingerprint,root);
  field('Provider provenance',JSON.stringify(data.provenance),root);
  field('Execution',JSON.stringify(data.execution),root);
  if (data.privacy.live_disclosure) field('Live privacy disclosure',data.privacy.live_disclosure,root);
  const nav = element('nav',undefined,root);
  const clear = element('button','Clear preview',nav);
  const prepare = element('button','Prepare copyable summary',nav);
  const summary = element('section',undefined,root);
  const rows = element('div',undefined,root);
  function judgment(title,result,parent) {
    element('h3',title,parent);
    field('Verdict',result.verdict ?? 'Not evaluated',parent);
    field('Execution / reason',result.execution+' / '+(result.reason ?? 'none'),parent);
    field('Linked evidence IDs',result.evidence_ids.join(', ') || 'None',parent);
    field('Uncertainty',result.uncertainty,parent);
    field('Confidence / probabilities',JSON.stringify({confidence:result.confidence,probabilities:result.probabilities}),parent);
    field('Audit hashes',JSON.stringify({request:result.request_hash,response:result.response_hash}),parent);
    field('Automated finding review',result.review_status,parent);
  }
  for (const row of data.claims) {
    const article = element('article',undefined,rows);
    element('h2',row.segment_id+' — '+row.outcome,article);
    element('p',row.qualifier,article,'notice');
    field('Normalized candidate ('+row.normalization+')',row.normalized_proposition,article);
    const columns = element('div',undefined,article,'columns');
    const paste = element('section',undefined,columns);
    element('h3','A. Pasted excerpt',paste);
    field('Speaker label / role', (row.speaker ?? 'Unattributed')+' / '+row.speaker_role+' / '+row.speaker_attribution,paste);
    field('Candidate kind / compound / timestamp',row.kind+' / '+row.compound_or_qualified+' / '+(row.timestamp ?? 'none'),paste);
    const p = row.paste_citation;
    field('Citation '+p.id+' · line '+p.line+' · UTF-16 ['+p.start+', '+p.end+')',p.text,paste);
    const l = p.original_line;
    field('Original line '+l.id+' · UTF-16 ['+l.start+', '+l.end+')',l.text,paste);
    judgment('Attribution check',row.attribution,paste);
    const source = element('section',undefined,columns);
    element('h3','B. Selected confessional source',source);
    const c = row.confession_citation;
    if (c) {
      field('Canonical citation',c.source_id+' · '+c.edition_id+' · '+c.article+' · '+c.revision+' · '+c.locator,source);
      field('Official source URL (text only)',c.url,source);
      field('Registry paraphrase ('+c.review_status+')',c.proposition,source);
      field('Recorded source reviewer IDs',c.reviewer_ids.join(', ') || 'None',source);
      field('Passage / checksum',c.passage_id ? c.passage_id+' · '+c.document_sha256+' · '+c.span_sha256 :
        'No approved passage: '+c.availability,source);
      if (c.span) field('Canonical span · UTF-16 ['+c.span.start+', '+c.span.end+')',
        c.span.text ?? 'Display rights not cleared; text withheld.',source);
    } else field('Source citation',row.selected_source ? 'Unresolved selection: '+row.selected_source.claim_id+
      ' / '+row.selected_source.revision : 'No source selected.',source);
    judgment('Source fidelity check',row.source_fidelity,source);
    element('h3','C. Independent scope gate',article);
    field('Scope / review',row.scope.decision+' / '+row.scope.review_status,article);
    field('Scope audit record',JSON.stringify(row.scope),article);
    judgment('D. Confessional comparison',row.comparison,article);
    field('Finding review',row.review_status+' — no human finding review completed',article);
    const label = element('label','Local correction note (not a verification or review): ',article);
    const note = element('textarea',undefined,label);
    note.autocomplete = 'off';
    note.maxLength = 1500;
    note.rows = 2;
  }
  for (const limitation of data.limitations) element('p',limitation,root);
  prepare.addEventListener('click',()=>{
    if (!window.confirm('Prepare a summary containing selected propositions and citation metadata? It may reveal sensitive beliefs. Nothing is sent or copied automatically.')) return;
    summary.replaceChildren();
    const out = element('textarea',undefined,summary);
    out.readOnly = true;
    out.rows = 12;
    out.value = ['TheoVerify research draft — '+data.mode+'; no human finding review.',
      ...data.claims.map(r=>r.segment_id+' | '+r.normalized_proposition+' | '+r.outcome+
        ' | paste '+r.paste_citation.line+':['+r.paste_citation.start+','+r.paste_citation.end+') | '+
        (r.confession_citation ? r.confession_citation.edition_id+' '+r.confession_citation.locator+
          ' '+r.confession_citation.revision+' '+(r.confession_citation.passage_id ?? 'passage unavailable') : 'source unresolved')+
        ' | '+r.qualifier)].join('\n');
    out.select();
  });
  clear.addEventListener('click',()=>{
    payload.textContent = '';
    data.claims.length = 0;
    root.replaceChildren();
    element('p','Preview cleared. Close this tab; remove any explicitly saved report file separately.',root);
  });
}

const CSS = 'body{margin:0;font:16px/1.55 system-ui,sans-serif;background:#f5f6f8;color:#202938}main{max-width:1150px;margin:auto;padding:24px}article{background:white;border:1px solid #cbd5e1;border-radius:10px;padding:20px;margin:18px 0}.columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.columns section{border:1px solid #dce2ea;border-radius:8px;background:#f8fafc;padding:14px;min-width:0}.value{white-space:pre-wrap;overflow-wrap:anywhere;margin-top:3px}.notice{background:#e8edf3;border-left:4px solid #64748b;padding:10px}button,textarea{font:inherit}button{margin:6px;padding:8px}textarea{display:block;width:95%;max-width:100%}@media(max-width:760px){.columns{grid-template-columns:1fr}}';

/** Explicit export only. No source text is interpreted as markup or script. */
export function portablePasteHtml(report, { confirmed = false } = {}) {
  invariant(confirmed === true, 'explicit sensitive report export confirmation required');
  invariant(report?.schema_version === SCHEMA && Array.isArray(report.claims) &&
    report.review_status === 'draft_unreviewed', 'invalid paste report');
  const payload = JSON.stringify(report).replace(/[<>&\u2028\u2029]/gu,c=>
    '\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  const script = '('+render.toString()+')();';
  const scriptHash = Buffer.from(hash(script),'hex').toString('base64');
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1">'+
    '<meta name="referrer" content="no-referrer">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-'+scriptHash+
    '\'; style-src \'unsafe-inline\'; connect-src \'none\'; img-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>TheoVerify — Paste verification</title><style>'+CSS+'</style></head>'+
    '<body><main id="report"></main><script id="report-data" type="application/json">'+payload+
    '</script><script>'+script+'</script></body></html>\n';
}
