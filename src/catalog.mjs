import { readFile } from 'node:fs/promises';

const SOURCE_URL = 'https://bfm.sbc.net/bfm2000/';
const ARTICLES = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII'];
const REVIEWS = new Set(['draft_unreviewed', 'reviewed', 'disputed']);

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export function validateRegistry(registry) {
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    throw new TypeError('registry must be an object');
  }
  const errors = [];
  const fail = (path, message) => errors.push(path + ': ' + message);
  if (!nonempty(registry.registry_id)) fail('registry_id', 'required');
  if (!nonempty(registry.title)) fail('title', 'required');
  if (registry.scope !== 'confessional_alignment_only') fail('scope', 'must remain confessional-only');
  if (registry.edition?.year !== 2000 || registry.edition?.article_VI_amended_on !== '2023-06-14') {
    fail('edition', 'must include BF&M 2000 and Article VI 2023 amendment');
  }
  if (registry.primary_source?.url !== SOURCE_URL || !validDate(registry.primary_source?.verified_on)) {
    fail('primary_source', 'official URL and verification date required');
  }
  if (!Array.isArray(registry.claims) || registry.claims.length === 0) fail('claims', 'required');
  const seen = new Set();
  for (const [i, claim] of (Array.isArray(registry.claims) ? registry.claims : []).entries()) {
    const path = 'claims[' + i + ']';
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) { fail(path, 'object required'); continue; }
    if (!nonempty(claim.id) || !/^BFM-(?:XVIII|XVII|XVI|XV|XIV|XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)-\d{2}$/.test(claim.id)) {
      fail(path + '.id', 'invalid stable ID');
    }
    if (seen.has(claim.id)) fail(path + '.id', 'duplicate');
    seen.add(claim.id);
    if (!ARTICLES.includes(claim.article) || !claim.id?.startsWith('BFM-' + claim.article + '-')) {
      fail(path + '.article', 'unknown or inconsistent');
    }
    if (!nonempty(claim.proposition) || !nonempty(claim.question)) fail(path, 'proposition and question required');
    if (claim.source?.url !== SOURCE_URL || !nonempty(claim.source?.locator) ||
        !claim.source.locator.startsWith('Article ' + claim.article)) {
      fail(path + '.source', 'exact official source and locator required');
    }
    if (claim.source?.revision !== (claim.article === 'VI' ? '2023-06-14' : '2000')) {
      fail(path + '.source.revision', 'wrong edition or amendment');
    }
    const review = claim.review;
    if (!REVIEWS.has(review?.status)) fail(path + '.review', 'unknown status');
    if (!Array.isArray(review?.signoffs)) { fail(path + '.review.signoffs', 'array required'); continue; }
    const reviewerIds = new Set();
    for (const [j, signoff] of review.signoffs.entries()) {
      if (!nonempty(signoff?.reviewer_id) || !nonempty(signoff?.perspective) ||
          !validDate(signoff?.reviewed_on) || signoff?.source_checked !== true) {
        fail(path + '.review.signoffs[' + j + ']', 'invalid source-checking signoff');
      }
      if (reviewerIds.has(signoff?.reviewer_id)) fail(path + '.review.signoffs[' + j + ']', 'duplicate reviewer');
      reviewerIds.add(signoff?.reviewer_id);
    }
    if (review.status === 'reviewed' && reviewerIds.size < 2) {
      fail(path + '.review', 'needs two independent human signoffs');
    }
  }
  const coverage = [...new Set((Array.isArray(registry.claims) ? registry.claims : []).map(x => x?.article))];
  if (!Array.isArray(registry.covered_articles) || JSON.stringify(registry.covered_articles) !== JSON.stringify(coverage)) {
    fail('covered_articles', 'must equal actual coverage');
  }
  if (errors.length) throw new TypeError('Invalid source registry:\n- ' + errors.join('\n- '));
  return registry;
}

export async function loadRegistry(path = new URL('../data/bfm2000/claims.json', import.meta.url)) {
  return validateRegistry(JSON.parse(await readFile(path, 'utf8')));
}
