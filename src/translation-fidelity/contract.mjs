import { createHash } from 'node:crypto';

export const SCHEMA = 'theoverify.translation-fidelity.v1';
export const METHOD = 'local-lexical-v1';
export const JEV_REVISION = '6e7d386b767c6043f37b862b7e36d0fc9075acd2';
export const MAX_BYTES = 1_000_000;
export const MAX_TEXT = 6000;
export const MAX_SEGMENTS = 30;
export const VERDICTS = ['supported', 'contradicted', 'insufficient'];
export const hash = text => createHash('sha256').update(text, 'utf8').digest('hex');
export const digest = value => hash(JSON.stringify(value));
export const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const invariant = (ok, message) => { if (!ok) throw new TypeError(message); };
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
const str = value => typeof value === 'string' && [...value].length <= MAX_TEXT &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
const validKeys = (value, allowed) => isObject(value) && Object.keys(value).every(k => allowed.includes(k));
export function span(text, start = 0, end = [...text].length) {
  const chars = [...text];
  invariant(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 &&
    end > start && end <= chars.length, 'invalid Unicode code-point span');
  return { start, end, text: chars.slice(start, end).join('') };
}
export function textHashes(segment) {
  return { source: hash(segment.source), target: hash(segment.target),
    back_translation: segment.back_translation === null ? null : hash(segment.back_translation) };
}
export function validateRequest(input) {
  invariant(validKeys(input, ['schema_version','asset_id','locale','rights','segments']) &&
    input.schema_version === SCHEMA && id(input.asset_id) &&
    typeof input.locale === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){1,3}$/.test(input.locale) &&
    ['synthetic_non_gold','original_cleared','explicitly_cleared','local_only'].includes(input.rights) &&
    Array.isArray(input.segments) && input.segments.length > 0 && input.segments.length <= MAX_SEGMENTS,
  'invalid request envelope');
  const seen = new Set();
  for (const s of input.segments) {
    invariant(validKeys(s, ['segment_id','start_ms','end_ms','source','target','back_translation','hashes',
      'control','source_claims','back_claims']) && id(s.segment_id) && !seen.has(s.segment_id) &&
      Number.isSafeInteger(s.start_ms) && Number.isSafeInteger(s.end_ms) &&
      s.start_ms >= 0 && s.end_ms > s.start_ms &&
      str(s.source) && s.source.trim() && str(s.target) &&
      (s.back_translation === null || str(s.back_translation)) &&
      ['actual','faithful_control','injected_fault'].includes(s.control), 'invalid segment');
    seen.add(s.segment_id);
    const expected = textHashes(s);
    invariant(validKeys(s.hashes, Object.keys(expected)) &&
      Object.keys(expected).every(k => s.hashes[k] === expected[k]), 'content hash mismatch');
    for (const [field, text] of [['source_claims', s.source], ['back_claims', s.back_translation]]) {
      if (s[field] === undefined) continue;
      invariant(typeof text === 'string' && Array.isArray(s[field]) && s[field].length > 0 &&
        s[field].length <= 16, 'invalid candidate frames');
      let prev = 0;
      for (const frame of s[field]) {
        invariant(validKeys(frame, ['start','end']) && frame.start >= prev, 'invalid or overlapping frames');
        const excerpt = span(text, frame.start, frame.end);
        invariant(excerpt.text.trim(), 'empty candidate frame');
        prev = frame.end;
      }
    }
  }
  invariant(Buffer.byteLength(JSON.stringify(input)) <= MAX_BYTES, 'request too large');
  return input;
}
export const review = () => ({ status: 'draft_unreviewed', native: 'pending', theology: 'pending' });
export const abstention = (input, s) => input.locale !== 'ps-AF' ? 'UNSUPPORTED_LOCALE' :
  !s.target.trim() ? 'TARGET_MISSING' : !s.back_translation?.trim() ? 'BACK_TRANSLATION_MISSING' : null;

// Do not infer speaker/quotation scope or split clauses. Caller-supplied frames
// must be verbatim; absent frames, the whole segment is a conservative candidate.
export function candidates(text, frames) {
  return frames ? frames.map(f => span(text, f.start, f.end)) : [span(text)];
}
export function jobsFor(s) {
  if (!s.back_translation?.trim()) return [];
  return [['source_to_back', 'source', 'back_translation', s.source_claims],
    ['back_to_source', 'back_translation', 'source', s.back_claims]].flatMap(
    ([direction, from, to, frames]) => candidates(s[from], frames).map((claim, index) => ({
      direction, claim_id: direction + ':' + index, claim_field: from, claim,
      evidence: [{ id: 'e0', field: to, ...span(s[to]) }],
      extraction: frames ? 'supplied_verbatim_candidate' : 'whole_segment_candidate'
    })));
}
export const verifierInput = job => ({
  claim: job.claim.text, evidence: job.evidence.map(({ id, text }) => ({ id, text }))
});
