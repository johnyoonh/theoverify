import { readFile } from 'node:fs/promises';
import { validateRegistry } from '../catalog.mjs';
import { validateSourceManifest, validateClaimSources } from '../sources.mjs';

const TASK_LABELS = Object.freeze({
  source_fidelity: ['supported','contradicted','insufficient'],
  source_scope: ['addressed','qualified','not_specified','undecidable'],
  user_stance: ['affirms','denies','unclear','unanswered'],
  confessional_alignment: ['aligned','conflicts','uncertain','not_assessed'],
});
const SPLITS = new Set(['development','validation','locked_test','unseen_topic']);
const slug = x => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{2,100}$/.test(x);
const isoDate = x => {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const date = new Date(x + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === x;
};
const error = (message) => { throw new TypeError('Invalid evaluation dataset: ' + message); };
const nonempty = x => typeof x === 'string' && x.trim().length > 0;

export const EVALUATION_TASK_LABELS = TASK_LABELS;

export function validateEvaluationDataset(dataset, registry, manifest) {
  validateRegistry(registry);
  validateClaimSources(registry, manifest);
  validateSourceManifest(manifest);
  if (!dataset || typeof dataset !== 'object' || Array.isArray(dataset)) error('object expected');
  if (dataset.schema_version !== '1.0.0') error('unknown schema_version');
  if (!slug(dataset.dataset_id)) error('invalid dataset_id');
  if (!['schema_fixture','expert_gold'].includes(dataset.kind)) error('kind must be schema_fixture or expert_gold');
  if (!Array.isArray(dataset.examples) || dataset.examples.length === 0) error('nonempty examples array required');
  if (dataset.registry_id !== registry.registry_id) error('registry/edition mismatch');
  const claimMap = new Map(registry.claims.map(c => [c.id, c]));
  const knownIds = new Set();
  const groupToSplit = new Map();
  const topicToSplits = new Map();
  const topicsInUnseen = new Set();
  for (const [index, row] of dataset.examples.entries()) {
    const where = 'examples[' + index + ']';
    if (!row || typeof row !== 'object' || Array.isArray(row)) error(where + ' object required');
    if (!slug(row.id) || knownIds.has(row.id)) error(where + ' duplicate or invalid id');
    knownIds.add(row.id);
    const claim = claimMap.get(row.claim_id);
    if (!claim) error(where + ' unknown doctrinal proposition');
    if (!Object.hasOwn(TASK_LABELS,row.task)) error(where + ' invalid task');
    if (!TASK_LABELS[row.task].includes(row.expected_label)) error(where + ' label incompatible with task');
    if (!SPLITS.has(row.split)) error(where + ' invalid split');
    if (!slug(row.paraphrase_family) || !slug(row.topic_id)) error(where + ' stable paraphrase_family/topic_id required');
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(row.language ?? '')) error(where + ' invalid language code');
    if (!nonempty(row.input_text)) error(where + ' input_text required');
    if (row.source_id !== 'sbc-bfm-2000-2023') error(where + ' canonical source_id required');
    const rev = claim.article === 'VI' ? '2023-06-14' : '2000';
    if (row.source_revision !== rev) error(where + ' wrong source edition/revision');
    if (groupToSplit.has(row.paraphrase_family) && groupToSplit.get(row.paraphrase_family) !== row.split) {
      error(where + ' paraphrase_family leaks across splits');
    }
    groupToSplit.set(row.paraphrase_family,row.split);
    const seenSplits = topicToSplits.get(row.topic_id) ?? new Set();
    seenSplits.add(row.split);
    topicToSplits.set(row.topic_id,seenSplits);
    if (row.split === 'unseen_topic') topicsInUnseen.add(row.topic_id);
    // Absence of retrieved evidence does not establish confessional silence.
    // Even synthetic fixtures must not positively label a text as not_specified.
    if (row.task === 'source_scope' && row.expected_label === 'not_specified') {
      const coverage = row.document_coverage;
      if (dataset.kind !== 'expert_gold' ||
          coverage?.edition_id !== registry.registry_id ||
          coverage?.status !== 'complete_reviewed' ||
          coverage?.source_id !== row.source_id ||
          !nonempty(coverage?.boundary_locator)) {
        error(where + ' not_specified requires complete human-reviewed edition coverage and boundary evidence');
      }
    }
    if (dataset.kind === 'schema_fixture') {
      if (row.provenance !== 'synthetic_unreviewed' || row.review?.status !== 'unreviewed') {
        error(where + ' fixture may not claim expert validation');
      }
    } else {
      if (row.provenance !== 'expert_adjudicated' || row.review?.status !== 'adjudicated') {
        error(where + ' gold requires expert adjudication');
      }
      if (claim.review.status !== 'reviewed') error(where + ' cannot be gold against an unreviewed confession claim');
      const reviewers = row.review.reviewers;
      if (!Array.isArray(reviewers) || new Set(reviewers).size < 2 ||
          reviewers.some(r => !slug(r))) error(where + ' requires two distinct expert reviewer IDs');
      if (!isoDate(row.review.adjudicated_on) || !nonempty(row.review.rationale)) {
        error(where + ' requires dated adjudication rationale');
      }
      if (row.task === 'source_fidelity' && row.expected_label !== 'insufficient') {
        if (!Array.isArray(row.evidence) || row.evidence.length === 0 ||
            row.evidence.some(span => span?.source_id !== row.source_id ||
              !slug(span?.span_id) || !nonempty(span?.locator))) {
          error(where + ' non-insufficient source fidelity requires source-linked evidence spans');
        }
      }
      if (row.task === 'source_scope' && row.expected_label === 'not_specified') {
        const coverage = row.document_coverage;
        if (coverage?.edition_id !== registry.registry_id ||
            coverage?.status !== 'complete_reviewed' ||
            !nonempty(coverage.boundary_locator) ||
            coverage?.source_id !== row.source_id) {
          error(where + ' not_specified requires full-edition human-reviewed coverage and boundary locator');
        }
      }
    }
  }
  for (const topic of topicsInUnseen) {
    const splits = topicToSplits.get(topic);
    if (splits.size > 1 || !splits.has('unseen_topic')) {
      error('unseen_topic leaked into another split: ' + topic);
    }
  }
  return dataset;
}

/** Reject evaluation scoring on synthetic fixtures regardless of their labels. */
export function assertPublishableGold(dataset, registry, manifest) {
  validateEvaluationDataset(dataset, registry, manifest);
  if (dataset.kind !== 'expert_gold') {
    throw new TypeError('Synthetic fixtures are not expert-reviewed theological gold and cannot be scored');
  }
  return true;
}

export async function loadEvaluationDataset(path, registry, manifest) {
  return validateEvaluationDataset(JSON.parse(await readFile(path,'utf8')),registry,manifest);
}
