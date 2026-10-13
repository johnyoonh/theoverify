import { validateRegistry } from './catalog.mjs';

const OUTCOMES = Object.freeze({
  affirm: 'aligned',
  deny: 'conflicts',
  unsure: 'uncertain',
  skip: 'not_assessed',
});

/**
 * Deterministic and research-only: evaluates explicitly selected positions,
 * not free text, model predictions, church membership, or theological truth.
 */
export function assessExplicitResponses(registry, input) {
  validateRegistry(registry);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('answers input must be an object');
  }
  if (input.registry_id !== registry.registry_id) {
    throw new TypeError('registry_id mismatch: refusing a different confessional edition');
  }
  if (!Array.isArray(input.answers)) throw new TypeError('answers must be an array');
  const known = new Set(registry.claims.map(x => x.id));
  const answers = new Map();
  for (const [i, row] of input.answers.entries()) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('answers[' + i + ']: object required');
    if (!known.has(row.claim_id)) throw new TypeError('answers[' + i + ']: unknown claim ID');
    if (answers.has(row.claim_id)) throw new TypeError('answers[' + i + ']: duplicate claim ID');
    if (!Object.hasOwn(OUTCOMES, row.stance)) {
      throw new TypeError('answers[' + i + ']: stance must be affirm, deny, unsure or skip');
    }
    answers.set(row.claim_id, row.stance);
  }
  const counts = { aligned: 0, conflicts: 0, uncertain: 0, not_assessed: 0 };
  const findings = registry.claims.map(claim => {
    const stance = answers.get(claim.id) ?? 'skip';
    const outcome = OUTCOMES[stance];
    counts[outcome]++;
    return {
      claim_id: claim.id,
      proposition: claim.proposition,
      question: claim.question,
      stance,
      outcome,
      source: { ...claim.source },
      source_review_status: claim.review.status,
    };
  });
  return {
    registry_id: registry.registry_id,
    mode: 'explicit_responses_only',
    status: 'research_prototype_unreviewed',
    determines_church_membership: false,
    church_affiliation: 'not_evaluated',
    denominational_similarity_score: null,
    warning: 'This is agreement with DRAFT paraphrases, not SBC membership, theological truth, or scholarly certification.',
    counts,
    findings,
  };
}
