import { abstention, span } from './contract.mjs';

const RULES = [
  ['NEGATION_CHANGED', 'critical', /\b(?:not|no|never|neither|nor|without|cannot)\b|n['’]t\b/giu],
  ['ACTOR_OR_FATHER_SON_CHANGED', 'critical', /\b(?:Father|Son|Jesus|Christ|God|Holy Spirit)\b/giu],
  ['MODALITY_CHANGED', 'warning', /\b(?:must|may|might|should|will|can|could)\b/giu],
  ['QUOTATION_OR_ATTRIBUTION_CHANGED', 'critical', /["“”‘’]|\b(?:(?:[A-Za-z]+\s+){1,2}(?:says?|said|teaches?|taught|claims?|denies?|denied))\b/giu],
  ['SCRIPTURE_REFERENCE_CHANGED', 'critical', /\b(?:[1-3]\s+)?[A-Za-z]+\s+\d+:\d+(?:[-–]\d+)?\b/gu],
  ['GRACE_WORKS_CHANGED', 'warning', /\b(?:grace|works)\b/giu],
  ['CRUCIFIXION_CHANGED', 'critical', /\b(?:crucif\w*|cross)\b/giu],
];
const matches = (text, re) => [...text.matchAll(re)].map(m => {
  const start = [...text.slice(0, m.index)].length;
  return span(text, start, start + [...m[0]].length);
});
const terms = text => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
export function localChecks(input, s) {
  const reason = abstention(input, s);
  if (reason) return { status: 'abstained', abstention: reason, findings: [{
    code: reason, severity: 'critical', rationale: 'Required diagnostic input is unavailable or unsupported.',
    source_spans: [], back_spans: []
  }] };
  const findings = [];
  for (const [code, severity, re] of RULES) {
    const a = matches(s.source, re), b = matches(s.back_translation, re);
    if (JSON.stringify(a.map(x => x.text.toLowerCase())) !== JSON.stringify(b.map(x => x.text.toLowerCase())))
      findings.push({ code, severity, rationale: 'Lexical marker changed; may be a paraphrase. Human adjudication required.',
        source_spans: a, back_spans: b });
  }
  const a = terms(s.source), b = terms(s.back_translation);
  const shared = [...a].filter(x => b.has(x)).length;
  for (const [code, condition] of [
    ['POSSIBLE_OMISSION', a.size > 0 && shared / a.size < 0.4],
    ['POSSIBLE_ADDITION', b.size > 0 && (b.size - shared) / b.size > 0.6]
  ]) if (condition) findings.push({ code, severity: 'warning',
    rationale: 'Low lexical overlap only; not proof of a semantic defect.',
    source_spans: [span(s.source)], back_spans: [span(s.back_translation)] });
  return { status: findings.length ? 'flagged' : 'no_diagnostic_finding', abstention: null, findings };
}
