/**
 * Ephemeral, conservative segmentation for user-pasted theological text.
 * Never interprets theological truth, speaker authenticity, or user identity.
 * Offsets are UTF-16 code units in the ORIGINAL text (JS String.slice).
 */
export const MAX_PASTE_CHARS = 60_000;
export const MAX_SEGMENTS = 350;
export const SOURCE_TYPES = Object.freeze(['sermon', 'conversation', 'ai_chat', 'other']);
const SOURCE_TYPE_SET = new Set(SOURCE_TYPES);
const LABEL_RE = /^([\p{L}][\p{L}\p{N} ._'-]{0,47}):[ \t]+/u;
const TIMESTAMP_RE = /^\[(\d{1,2}:\d{2}(?::\d{2})?)\][ \t]*/u;
const SENTENCE_SEGMENTER = new Intl.Segmenter('en', { granularity: 'sentence' });
const MODEL_ROLES = new Set(['assistant', 'chatgpt', 'gemini', 'model', 'ai']);
const CONTROL_ROLES = new Set(['system', 'developer', 'tool']);

function eachLine(original) {
  const lines = [];
  const newline = /\r\n|\r|\n/g;
  let start = 0;
  let line = 1;
  for (const match of original.matchAll(newline)) {
    lines.push({ text: original.slice(start, match.index), start, line });
    start = match.index + match[0].length;
    line += 1;
  }
  lines.push({ text: original.slice(start), start, line });
  return lines;
}

function classify(text, speakerRole) {
  if (speakerRole === 'ai_generated') return 'ai_generated';
  if (speakerRole === 'control_text') return 'control_text';
  const s = text.trim();
  if (/^(?:>|["'“‘「『])/u.test(s)) return 'quotation';
  if (/[?？]\s*["'”’」』)]*$/u.test(s)) return 'question';
  if (/^(?:what if|suppose|imagine|assuming|if\b|hypothetically\b|가령|만약|예를 들어)/iu.test(s)) return 'hypothetical';
  if (/^(?:according to\b|(?:he|she|they|someone|the pastor|my friend) (?:said|says|believes|claims)\b|[^.!?]{1,45}\s+(?:said|says|believes|claimed)\s+(?:that\b|["'“]))/iu.test(s)) return 'reported_speech';
  if (/^(?:I|we)\s+(?:believe|affirm|confess|hold|think|am convinced|are convinced)\b|^(?:저는|나는|우리는|저희는)\s*[^.!?]{0,32}(?:믿습니다|믿어요|믿는다|생각합니다|생각해요)/iu.test(s)) return 'explicit_belief_candidate';
  return 'statement_candidate';
}

function getSpeakerRole(label) {
  if (!label) return 'unattributed';
  const normalized = label.trim().toLowerCase();
  if (MODEL_ROLES.has(normalized)) return 'ai_generated';
  if (CONTROL_ROLES.has(normalized)) return 'control_text';
  return 'labeled_participant'; // 'User:' DOES NOT prove this is the uploader.
}

function trimSlice(fullText, start, end) {
  while (start < end && /\s/u.test(fullText[start])) start++;
  while (end > start && /\s/u.test(fullText[end - 1])) end--;
  return { start, end };
}

/** Parse only; no network, persistence, model calls or belief verification. */
export function parsePaste({ text, sourceType = 'other' } = {}) {
  if (typeof text !== 'string') throw new TypeError('Paste must be plain text.');
  if (!SOURCE_TYPE_SET.has(sourceType)) throw new TypeError('Unsupported source type.');
  if (!text.trim()) throw new RangeError('Paste text cannot be empty.');
  if (text.length > MAX_PASTE_CHARS) throw new RangeError('Paste exceeds ' + MAX_PASTE_CHARS + ' UTF-16 code units. Select a smaller excerpt.');

  const segments = [];
  let lineCount = 0;
  for (const line of eachLine(text)) {
    lineCount = line.line;
    if (!line.text.trim()) continue;
    const nonwhite = line.text.search(/\S/u);
    const lineContent = line.text.slice(nonwhite);
    let prefixLength = 0;
    let stamp = null;
    let speaker = null;
    let speakerAttribution = 'unattributed';

    const stampMatch = lineContent.match(TIMESTAMP_RE);
    if (stampMatch) { stamp = stampMatch[1]; prefixLength += stampMatch[0].length; }
    const contentAfterStamp = lineContent.slice(prefixLength);
    const labelMatch = contentAfterStamp.match(LABEL_RE);
    if (labelMatch && !/\d\s*:\s*\d/.test(labelMatch[1])) {
      speaker = labelMatch[1].trim();
      speakerAttribution = 'explicit_unverified_label';
      prefixLength += labelMatch[0].length;
    }
    const bodyStart = line.start + nonwhite + prefixLength;
    const bodyEnd = line.start + line.text.length;
    const role = getSpeakerRole(speaker);
    const body = text.slice(bodyStart, bodyEnd);
    if (!body.trim()) continue;

    // Segment by sentence for preview, not by atomic *theological* proposition.
    for (const part of SENTENCE_SEGMENTER.segment(body)) {
      const { start, end } = trimSlice(text, bodyStart + part.index, bodyStart + part.index + part.segment.length);
      if (start === end) continue;
      const originalSlice = text.slice(start, end);
      const kind = classify(originalSlice, role);
      segments.push({
        id: 'segment-' + String(segments.length + 1).padStart(4, '0'),
        text: originalSlice,
        span: { start, end, line: line.line, offset_unit: 'utf16' },
        speaker,
        speaker_role: role,
        speaker_attribution: speakerAttribution,
        timestamp: stamp,
        kind,
        compound_or_qualified: /\b(?:and|but|although|however)\b|(?:그리고|하지만|그런데)/iu.test(originalSlice),
        assertion_review: 'unreviewed',
        belief_owner_confirmed: false,
      });
      if (segments.length > MAX_SEGMENTS) {
        throw new RangeError('Paste has more than ' + MAX_SEGMENTS + ' segments. Select a smaller excerpt.');
      }
    }
  }
  return {
    schema_version: '1.0.0',
    mode: 'local_parse_only',
    source_type: sourceType,
    input_length: text.length,
    line_count: lineCount,
    raw_text_persisted: false,
    evidence_verified: false,
    confessional_assessment: 'not_performed',
    segments,
    limitations: [
      'Speaker labels are supplied by the pasted text and are not authenticated.',
      'Sentence segments are not guaranteed to be atomic theological propositions.',
      'Quotations, questions, reported speech and AI responses do not prove speaker endorsement.',
      'No doctrinal, heresy, cult, abuse, or whole-person assessment is performed.',
    ],
  };
}
