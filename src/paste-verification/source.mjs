import { hash, digest, isHash } from '../translation-fidelity/contract.mjs';

const ARTICLES = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII'];
const nonempty = x => typeof x === 'string' && !!x.trim();
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10) === x;
const twoSignoffs = xs => Array.isArray(xs) && xs.length >= 2 &&
  xs.every(x => nonempty(x?.reviewer_id) && nonempty(x?.perspective) &&
    date(x?.reviewed_on) && x?.source_checked === true) &&
  new Set(xs.map(x => x.reviewer_id)).size === xs.length;
const fullCoverage = xs => Array.isArray(xs) && xs.length === ARTICLES.length &&
  ARTICLES.every(x => xs.includes(x));

export const registryFingerprint = registry => digest(registry);

/**
 * Separate operator-supplied, rights-reviewed local evidence. The checked-in
 * manifest remains metadata-only. Never retrieve a URL or treat metadata as text.
 * Structural checks do not authenticate reviewer identities or licensing.
 */
export function approvedPassage(bundle, registry, claim) {
  if (!bundle || !claim) return { reason: 'SOURCE_PASSAGE_UNAVAILABLE' };
  const approval = bundle.approval;
  if (bundle.edition_id !== registry.registry_id || bundle.source_id !== claim.source.source_id ||
      bundle.url !== claim.source.url || bundle.registry_fingerprint !== registryFingerprint(registry))
    return { reason: 'SOURCE_VERSION_MISMATCH' };
  if (typeof bundle.document !== 'string' || !bundle.document.trim() ||
      bundle.document.length > 1_000_000 || !isHash(bundle.document_sha256) ||
      hash(bundle.document) !== bundle.document_sha256)
    return { reason: 'SOURCE_DOCUMENT_INVALID' };
  if (!nonempty(bundle.license) || approval?.edition_verified !== true ||
      approval?.file_license_reviewed !== true || approval?.contamination_reviewed !== true ||
      approval?.local_analysis_cleared !== true || !twoSignoffs(approval.signoffs))
    return { reason: 'SOURCE_APPROVAL_MISSING' };
  if (!Array.isArray(bundle.passages)) return { reason: 'SOURCE_PASSAGE_UNAVAILABLE' };
  const matches = bundle.passages.filter(p => p?.claim_id === claim.id);
  if (matches.length !== 1) return { reason: 'SOURCE_PASSAGE_UNAVAILABLE' };
  const p = matches[0];
  if (p.revision !== claim.source.revision || p.locator !== claim.source.locator)
    return { reason: 'SOURCE_VERSION_MISMATCH' };
  if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(p.passage_id ?? '') ||
      !Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) ||
      p.start < 0 || p.end <= p.start || p.end > bundle.document.length ||
      p.end - p.start > 6000)
    return { reason: 'SOURCE_SPAN_INVALID_OR_OVERSIZED' };
  const text = bundle.document.slice(p.start,p.end);
  if (!text.trim() || hash(text) !== p.sha256)
    return { reason: 'SOURCE_SPAN_CHECKSUM_MISMATCH' };
  return {
    evidence: { id: p.passage_id, field: 'canonical_document', start: p.start,
      end: p.end, offset_unit: 'utf16', text },
    document_sha256: bundle.document_sha256, span_sha256: p.sha256,
    display_cleared: approval.display_cleared === true,
    remote_cleared: approval.remote_cleared === true,
  };
}

/** No provider result can set scope. Require independently reviewed full-edition
 * evidence tied to the exact candidate, source version and boundary passage.
 * Even positive decisions abstain until the complete scope record is available.
 */
export function scopeGate(bundle, registry, claim, candidate, passage) {
  const unknown = reason => ({ decision: 'undecidable', reason, review_status: 'draft_unreviewed',
    complete_edition_review: false });
  if (!claim || claim.review.status !== 'reviewed' || !passage?.evidence)
    return unknown('REVIEWED_SOURCE_UNAVAILABLE');
  const matches = Array.isArray(bundle?.scope) ? bundle.scope.filter(s =>
    s?.claim_id === claim.id && s?.candidate_sha256 === hash(candidate)) : [];
  if (matches.length !== 1) return unknown('SCOPE_REVIEW_MISSING');
  const s = matches[0];
  if (s.edition_id !== registry.registry_id || s.registry_fingerprint !== registryFingerprint(registry) ||
      s.document_sha256 !== passage.document_sha256 || s.revision !== claim.source.revision ||
      s.boundary_passage_id !== passage.evidence.id)
    return unknown('SCOPE_VERSION_MISMATCH');
  if (!['addressed','qualified','not_specified','undecidable'].includes(s.decision) ||
      s.status !== 'reviewed' || !fullCoverage(s.covered_articles) ||
      s.complete_edition_review !== true || !twoSignoffs(s.signoffs) || !nonempty(s.rationale))
    return unknown('COMPLETE_EDITION_SCOPE_REVIEW_MISSING');
  return { decision: s.decision, reason: 'INDEPENDENT_RECORDED_SCOPE_REVIEW',
    rationale: s.rationale, review_status: 'reviewed', complete_edition_review: true,
    document_sha256: s.document_sha256, candidate_sha256: s.candidate_sha256,
    registry_fingerprint: s.registry_fingerprint, boundary_passage_id: s.boundary_passage_id,
    reviewer_ids: s.signoffs.map(x => x.reviewer_id) };
}
