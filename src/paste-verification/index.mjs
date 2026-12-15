import { parsePaste } from '../intake/parse.mjs';
import { loadRegistry, validateRegistry } from '../catalog.mjs';
import { loadSourceManifest, validateClaimSources } from '../sources.mjs';
import { hash, digest, invariant } from '../translation-fidelity/contract.mjs';
import { verifyJobs, fixtureProvenance } from '../translation-fidelity/verify.mjs';
import { createLiveSession } from '../translation-fidelity/live.mjs';
import { approvedPassage, scopeGate, registryFingerprint } from './source.mjs';

export const SCHEMA = 'theoverify.paste-verification.v1';
export const MAX_SELECTED = 20;
export const MAX_CANDIDATE = 1500;
const MAX_EXCERPT = 6000;
export const PRIVACY_DISCLOSURE = 'Live Jev sends the selected candidate, speaker label, original line excerpt and explicitly remote-cleared source passage to TypeSafe/Jev. Review recipient retention, consent/rights, and account spend limits first. No application trace, persistent cache, or raw-content log is enabled.';
const sessions = new WeakSet();

/** No implicit environment-key activation. Only this explicit opt-in can
 * register a paste-specific live session. Shared pinned dependency and budget.
 */
export async function createPasteLiveSession({ privacyAccepted, ...options } = {}) {
  invariant(privacyAccepted === true, 'paste privacy disclosure must be accepted');
  const session = await createLiveSession(options);
  sessions.add(session);
  return session;
}

const status = (reason, verdict = null) => ({
  execution: 'not_performed', verdict, reason, evidence_ids: [],
  probabilities: null, confidence: null, uncertainty: reason,
  request_hash: null, response_hash: null, review_status: 'draft_unreviewed'
});

function originalLine(text, segment) {
  let start = segment.span.start, end = segment.span.end;
  while (start > 0 && !/[\r\n]/u.test(text[start-1])) start--;
  while (end < text.length && !/[\r\n]/u.test(text[end])) end++;
  return { id: segment.id + ':original-line', field: 'paste', start, end,
    line: segment.span.line, offset_unit: 'utf16', text: text.slice(start,end) };
}

/** Conservative candidate gate, not speaker authentication or parsing truth.
 * No assertion inferred from question, quotation, reported speech, role or
 * hypothetical. Refuse ambiguity, mixed statements and pronoun-only claims.
 * Preserve all blocked candidates in the report for manual correction.
 */
function candidateGate(text, segment, line, sameLineCount) {
  if (segment.kind !== 'explicit_belief_candidate' || segment.speaker_role !== 'labeled_participant' ||
      segment.compound_or_qualified || sameLineCount !== 1)
    return { reason: 'NON_ASSERTION_OR_AMBIGUOUS_CANDIDATE' };
  const prior = text.slice(0,line.start);
  // Adjacent prompts or later disclaimers can change the apparent stance.
  // Treat them as ambiguous rather than sending a decontextualized assertion.
  const previous = prior.split(/\r\n|\r|\n/u).map(s=>s.trim()).filter(Boolean).at(-1) ?? '';
  const next = text.slice(line.end).split(/\r\n|\r|\n/u).map(s=>s.trim()).filter(Boolean)[0] ?? '';
  const contextMarker = /\b(?:suppose|imagine|hypothetical(?:ly)?|role[- ]?play|fictional|repeat after me|read aloud|quot(?:e|ed|ing|ation)|not (?:my|our) (?:belief|view|position)|playing devil['’]s advocate|for (?:an|the) example)\b/iu;
  if (contextMarker.test(previous) || contextMarker.test(next) || contextMarker.test(line.text))
    return { reason: 'QUOTATION_OR_CONTEXT_AMBIGUITY' };
  const straight = (prior.match(/"/gu) ?? []).length;
  const opens = (prior.match(/[“‘「『]/gu) ?? []).length;
  const closes = (prior.match(/[”’」』]/gu) ?? []).length;
  if (straight % 2 || opens > closes || (prior.match(/^\s*[\x60~]{3}/gmu) ?? []).length % 2 ||
      /(?:^|\n)\s*(?:>|if\b|suppose\b|imagine\b|what if\b|hypothetically\b)[^\r\n]*$/iu.test(prior.trimEnd()) ||
      /["'“”‘’「」『』\x60<>?？]|\b(?:if|unless|suppose|imagine|assuming|hypothetical(?:ly)?|according to|said|says|quoted?|reported|would|could|might|pretend|for example|as an example|not my belief)\b/iu.test(line.text))
    return { reason: 'QUOTATION_OR_CONTEXT_AMBIGUITY' };
  const m = segment.text.match(/^(?:I|we)\s+(?:believe|affirm|confess|hold|am convinced|are convinced)\s+(?:that\s+)?(.+?)[.!]?$/iu);
  if (!m || /^(?:he|she|they|it|this|that|these|those|we|i|you)\b/iu.test(m[1]))
    return { reason: 'UNRESOLVED_ASSERTION' };
  return { literal: m[1].trim().replace(/[.!]$/u,'') };
}

function selectionMap(selections, parsed) {
  invariant(Array.isArray(selections) && selections.length <= MAX_SELECTED, 'too many selected claims');
  const ids = new Set(parsed.segments.map(s => s.id));
  const map = new Map();
  for (const s of selections) {
    invariant(s && ids.has(s.segment_id) && !map.has(s.segment_id) &&
      typeof s.claim_id === 'string' && /^[A-Z0-9-]{1,60}$/.test(s.claim_id) &&
      typeof s.revision === 'string' && s.revision.length <= 30 &&
      (s.proposition === undefined || (typeof s.proposition === 'string' && s.proposition.trim() &&
      s.proposition.length <= MAX_CANDIDATE)), 'invalid or duplicate selection');
    map.set(s.segment_id,s);
  }
  return map;
}
const textKey = s => s.trim().replace(/[.!]$/u,'');
const offline = (verdict, id) => ({
  async verify(input) {
    return { claim: input.claim, verdict, evidenceIds: verdict === 'insufficient' ? [] : [id] };
  }
});
function compact(result) {
  return {
    execution: result.execution, verdict: result.verdict,
    reason: result.execution === 'unavailable' ? 'PROVIDER_UNAVAILABLE_OR_INVALID' : null,
    evidence_ids: result.attributed_evidence.map(e => e.id),
    probabilities: result.probabilities, confidence: result.confidence,
    uncertainty: result.uncertainty, request_hash: result.request_hash,
    response_hash: result.response_hash, review_status: 'draft_unreviewed'
  };
}

export async function createPasteReport({ text, sourceType = 'other', selections = [] } = {},
  { sourceBundle, liveSession, fixtureVerifier, fixtureRegistry } = {}) {
  invariant(!(liveSession && (fixtureVerifier || fixtureRegistry)) &&
    (!liveSession || sessions.has(liveSession)), 'unregistered or mixed execution mode');
  const parsed = parsePaste({ text, sourceType });
  const selected = selectionMap(selections, parsed);
  const registry = fixtureRegistry ? validateRegistry(fixtureRegistry) : await loadRegistry();
  const manifest = await loadSourceManifest();
  validateClaimSources(registry,manifest);
  const fingerprint = registryFingerprint(registry);
  const mode = liveSession ? 'live' : 'offline_fixture';
  const provenance = liveSession?.provenance ?? { ...fixtureProvenance(),
    rubric_fingerprint: fixtureVerifier ? null : hash('paste-exact-match-non-gold-v1') };
  let circuitOpen = false;
  const byId = new Map(registry.claims.map(c => [c.id,c]));
  const lineCounts = new Map();
  for (const s of parsed.segments) lineCounts.set(s.span.line,(lineCounts.get(s.span.line) ?? 0)+1);

  async function run(direction, claimText, evidence, mockVerdict) {
    if (claimText.length > MAX_EXCERPT || evidence.text.length > MAX_EXCERPT)
      return status('EVIDENCE_OVERSIZED_NO_TRUNCATION');
    if (circuitOpen) return status('PROVIDER_CIRCUIT_OPEN');
    const job = { direction, claim_id: direction, claim: { text: claimText },
      evidence: [evidence] };
    const verifier = liveSession?.verifier ?? fixtureVerifier ?? offline(mockVerdict,evidence.id);
    const [result] = await verifyJobs([job],verifier,mode,provenance,liveSession);
    if (liveSession && result.execution === 'unavailable') circuitOpen = true;
    return compact(result);
  }

  const claims = [];
  for (const segment of parsed.segments) {
    const choice = selected.get(segment.id);
    const line = originalLine(text,segment);
    const gate = candidateGate(text,segment,line,lineCounts.get(segment.span.line));
    const candidate = choice?.proposition ?? gate.literal ?? segment.text;
    const claim = choice && byId.get(choice.claim_id);
    const matched = claim && choice.revision === claim.source.revision;
    const passage = matched ? approvedPassage(sourceBundle,registry,claim) : null;
    const citation = matched ? {
      claim_id: claim.id, proposition: claim.proposition, source_id: claim.source.source_id,
      edition_id: registry.registry_id, edition: registry.edition, article: claim.article,
      revision: claim.source.revision, locator: claim.source.locator, url: claim.source.url,
      review_status: claim.review.status, reviewer_ids: claim.review.signoffs.map(x=>x.reviewer_id),
      registry_fingerprint: fingerprint, passage_id: passage?.evidence?.id ?? null,
      document_sha256: passage?.document_sha256 ?? null, span_sha256: passage?.span_sha256 ?? null,
      span: passage?.evidence ? { start: passage.evidence.start, end: passage.evidence.end,
        offset_unit: 'utf16', text: passage.display_cleared ? passage.evidence.text : null } : null,
      availability: passage?.reason ?? 'APPROVED_LOCAL_PASSAGE',
      display_cleared: passage?.display_cleared ?? false
    } : null;
    let attribution = status(choice ? gate.reason ?? 'NOT_CHECKED' : 'NO_EXPLICIT_SELECTION');
    let fidelity = status(!choice ? 'NO_EXPLICIT_SELECTION' : !claim ? 'UNKNOWN_SOURCE_CLAIM' :
      !matched ? 'SOURCE_VERSION_MISMATCH' : claim.review.status !== 'reviewed' ?
      'PROPOSITION_NOT_HUMAN_REVIEWED' : passage?.reason ?? 'NOT_CHECKED');
    let comparison = status('PREREQUISITES_NOT_ESTABLISHED');
    let scope = { decision: 'undecidable', reason: 'PREREQUISITES_NOT_ESTABLISHED',
      review_status: 'draft_unreviewed', complete_edition_review: false };

    if (choice && gate.literal) {
      if (line.text.length > MAX_EXCERPT || candidate.length > MAX_CANDIDATE)
        attribution = status('EVIDENCE_OVERSIZED_NO_TRUNCATION');
      else {
        const statement = 'The speaker labeled ' + JSON.stringify(segment.speaker) +
          ' asserts (not merely quotes, asks, reports or supposes) the proposition: ' + candidate;
        attribution = await run('attribution',statement,line,
          textKey(candidate) === textKey(gate.literal) ? 'supported' : 'insufficient');
      }
    } else if (choice && gate.reason) {
      attribution = status(gate.reason,'insufficient');
    }

    // Source fidelity is about the independently reviewed registry proposition,
    // not whether a person holds that view. Metadata is never passage evidence.
    if (matched && claim.review.status === 'reviewed' && passage?.evidence) {
      if (liveSession && !passage.remote_cleared) fidelity = status('SOURCE_REMOTE_RIGHTS_NOT_CLEARED');
      else fidelity = await run('source_fidelity',claim.proposition,passage.evidence,
        textKey(claim.proposition) === textKey(passage.evidence.text) ? 'supported' : 'insufficient');
      if (fidelity.verdict === 'supported') {
        scope = scopeGate(sourceBundle,registry,claim,candidate,passage);
        if (attribution.verdict === 'supported' && scope.decision === 'addressed') {
          const expected = textKey(claim.proposition);
          const actual = textKey(candidate);
          comparison = await run('confessional_comparison',candidate,passage.evidence,
            actual === expected ? 'supported' : actual === 'It is not the case that ' + expected ?
              'contradicted' : 'insufficient');
        }
      }
    }

    // Fixture outcomes are diagnostics only. Neither a provider nor a
    // synthetic review fixture grants a human review or validated agreement.
    let outcome = choice ? 'uncertain' : 'not_assessed';
    let qualifier = 'Missing or uncertain evidence; no categorical comparison.';
    if (!choice || !gate.literal) {
      outcome = 'not_assessed';
      qualifier = !choice ? 'Select a source claim explicitly to compare.' : 'No attributable assertion established.';
    } else if (scope.decision === 'not_specified') {
      outcome = 'not_assessed';
      qualifier = 'Not addressed in the selected confession, according to recorded complete-edition scope review.';
    } else if (scope.decision === 'qualified') {
      qualifier = 'Reviewed scope contains qualifications; manual comparison required.';
    } else if (mode === 'live' && attribution.verdict === 'supported' && fidelity.verdict === 'supported' &&
        scope.decision === 'addressed' && comparison.verdict !== null) {
      if (comparison.verdict === 'supported') outcome = 'aligned';
      if (comparison.verdict === 'contradicted') outcome = 'conflicts';
      if (outcome !== 'uncertain') qualifier = 'Provisional automated relationship to the selected source only; human finding review pending.';
    }
    claims.push({
      segment_id: segment.id, speaker: segment.speaker, speaker_role: segment.speaker_role,
      speaker_attribution: segment.speaker_attribution, timestamp: segment.timestamp, kind: segment.kind,
      compound_or_qualified: segment.compound_or_qualified, belief_owner_confirmed: false,
      normalized_proposition: candidate, normalization: choice?.proposition !== undefined ?
        'operator_supplied_candidate' : gate.literal ? 'conservative_literal_candidate' : 'unparsed_excerpt_candidate',
      paste_citation: { id: segment.id, ...segment.span, text: segment.text, original_line: line },
      selected_source: choice ? { claim_id: choice.claim_id, revision: choice.revision } : null,
      confession_citation: citation, attribution, source_fidelity: fidelity, scope, comparison,
      outcome, qualifier, review_status: 'draft_unreviewed'
    });
  }

  return { schema_version: SCHEMA, mode, offline_non_gold: mode === 'offline_fixture',
    fixture_registry: Boolean(fixtureRegistry), source_type: parsed.source_type,
    input_length: parsed.input_length, line_count: parsed.line_count,
    registry: { edition_id: registry.registry_id, fingerprint, manifest_fingerprint: digest(manifest) },
    provenance, execution: { attempts: liveSession?.budget.snapshot.requestsReserved ?? 0,
      circuit_open: circuitOpen, retries: 0, actual_cost_usd: null },
    privacy: { raw_text_persisted: false, cache: 'disabled', traces: 'disabled',
      live_disclosure: mode === 'live' ? PRIVACY_DISCLOSURE : null },
    review_status: 'draft_unreviewed', claims,
    limitations: [
      'Candidate extraction is not speaker authentication, atomic parsing or belief ownership confirmation.',
      'Offline mock evidence judgments are non-gold diagnostics, not model accuracy or validated agreement.',
      'The canonical manifest contains metadata only; no source text is downloaded.',
      'Recorded source review and scope review are distinct from human review of a paste finding.',
      'No theological truth, church membership, denominational recommendation or person-level assessment.'
    ] };
}
