import { readFile } from 'node:fs/promises';
import { validateRegistry } from './catalog.mjs';

const KINDS = new Set([
  'canonical_confession','historical_reference','institutional_reference',
  'corpus_candidate','benchmark_candidate','model_candidate','tool_candidate',
]);
const isNonempty = x => typeof x === 'string' && x.trim().length > 0;
const isDate = x => {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const d = new Date(x + 'T00:00:00.000Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x;
};
const isSafeUrl = url => {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.hash;
  } catch { return false; }
};
const fail = message => { throw new TypeError('Invalid source manifest: ' + message); };

export function validateSourceManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) fail('object required');
  if (manifest.schema_version !== '1.0.0') fail('schema_version must be 1.0.0');
  if (manifest.policy !== 'source_first_metadata_only') fail('must remain metadata-only');
  if (!Array.isArray(manifest.sources) || manifest.sources.length === 0) fail('nonempty sources required');
  if (!isDate(manifest.updated_on)) fail('invalid updated_on date');
  const ids = new Set();
  const urls = new Set();
  let canonicals = 0;
  for (const [i, source] of manifest.sources.entries()) {
    const path = 'sources[' + i + ']';
    if (!source || typeof source !== 'object' || Array.isArray(source)) fail(path + ' must be an object');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(source.id ?? '')) fail(path + ' invalid id');
    if (ids.has(source.id)) fail(path + ' duplicate id');
    ids.add(source.id);
    if (!isNonempty(source.title)) fail(path + ' title required');
    if (!isSafeUrl(source.url)) fail(path + ' HTTPS URL required');
    if (urls.has(source.url)) fail(path + ' duplicate URL');
    urls.add(source.url);
    if (!KINDS.has(source.kind)) fail(path + ' unsupported kind');
    if (!isDate(source.verified_on)) fail(path + ' verified_on required');
    if (source.acquisition !== 'metadata_only') fail(path + ' only metadata-only acquisition approved');
    if (!source.rights || !isNonempty(source.rights.content_license) ||
        !isNonempty(source.rights.code_license) ||
        !['not_cleared','per_item_review','license_review_required'].includes(source.rights.redistribution)) {
      fail(path + ' must record distinct content/code licenses and non-cleared redistribution');
    }
    const github = new URL(source.url).hostname === 'github.com';
    if (github && !/^[0-9a-f]{40}$/.test(source.git_commit_sha ?? '')) {
      fail(path + ' GitHub source must pin immutable 40-character revision');
    }
    if (!github && source.git_commit_sha !== undefined) fail(path + ' git SHA only for GitHub source');
    if (source.claim_reference === true) {
      canonicals++;
      if (source.kind !== 'canonical_confession' ||
          source.url !== 'https://bfm.sbc.net/bfm2000/' ||
          source.edition_id !== 'bfm2000-articleVI-2023' ||
          source.id !== 'sbc-bfm-2000-2023') {
        fail(path + ' canonical source identity/edition mismatch');
      }
    } else if (source.kind === 'canonical_confession') {
      fail(path + ' canonical confession must explicitly identify claim_reference');
    }
  }
  if (canonicals !== 1) fail('exactly one approved canonical confession required');
  return manifest;
}

export function validateClaimSources(registry, manifest) {
  validateRegistry(registry);
  validateSourceManifest(manifest);
  const sources = new Map(manifest.sources.map(s => [s.id, s]));
  for (const claim of registry.claims) {
    const source = sources.get(claim.source?.source_id);
    if (!source || !source.claim_reference || source.edition_id !== registry.registry_id) {
      throw new TypeError('Claim ' + claim.id + ' must reference approved canonical confession and exact edition');
    }
    if (claim.source.url !== source.url) throw new TypeError('Claim ' + claim.id + ' source URL mismatch');
    if (claim.source.revision !== (claim.article === 'VI' ? '2023-06-14' : '2000')) {
      throw new TypeError('Claim ' + claim.id + ' source revision mismatch');
    }
  }
  return true;
}

export async function loadSourceManifest(path = new URL('../data/sources/manifest.json', import.meta.url)) {
  return validateSourceManifest(JSON.parse(await readFile(path, 'utf8')));
}
