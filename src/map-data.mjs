const EVIDENCE_KINDS = new Set(['explicit', 'interpretive', 'insufficient']);
const COMPARISON_KINDS = new Set(['interpretive', 'difference', 'common_ground']);
const SOURCE_HOSTS = new Set(['www.churchofjesuschrist.org', 'bfm.sbc.net']);

function requireValue(condition, message) {
  if (!condition) throw new Error(`Invalid research map: ${message}`);
}
function text(value, name) {
  requireValue(typeof value === 'string' && value.trim().length > 0, `${name} is required`);
}
function draft(value, name) {
  requireValue(value?.reviewStatus === 'draft_unreviewed', `${name} must remain draft_unreviewed`);
}
function unique(values, label) {
  requireValue(new Set(values).size === values.length, `duplicate ${label}`);
  for (const id of values) requireValue(typeof id === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(id), `invalid ${label}`);
}

/** Validate the limited curated demo. Passing this check is not theological review. */
export function validateResearchMap(data) {
  requireValue(data?.schemaVersion === '1.0.0', 'unsupported schema version');
  draft(data, 'map');
  text(data.id, 'map id');
  text(data.title, 'title');
  text(data.description, 'description');
  text(data.methodNote, 'method note');
  requireValue(Array.isArray(data.sources) && data.sources.length > 0, 'sources are required');
  requireValue(Array.isArray(data.cases) && data.cases.length > 0, 'cases are required');
  unique(data.sources.map(source => source.id), 'source id');
  unique(data.cases.map(item => item.id), 'case id');
  const sources = new Map(data.sources.map(source => [source.id, source]));
  for (const source of data.sources) {
    draft(source, 'source');
    requireValue(source.acquisitionPolicy === 'metadata_only', 'source acquisition must remain metadata_only');
    for (const field of ['title', 'edition', 'locator', 'scopeNote', 'tradition']) text(source[field], `source ${field}`);
    let url;
    try { url = new URL(source.url); } catch { throw new Error('Invalid research map: invalid source URL'); }
    requireValue(url.protocol === 'https:' && !url.username && !url.password && !url.port && SOURCE_HOSTS.has(url.hostname), 'source must use an allowlisted official HTTPS URL');
  }
  requireValue(sources.has(data.entryPoint?.sourceId), 'entry point must cite a known source');
  const propositionIds = [];
  for (const item of data.cases) {
    draft(item, 'case');
    for (const field of ['title', 'question', 'topic', 'summary']) text(item[field], `case ${field}`);
    draft(item.comparison, 'comparison');
    requireValue(COMPARISON_KINDS.has(item.comparison.kind), 'comparison kind is not permitted');
    text(item.comparison.label, 'comparison label');
    text(item.comparison.rationale, 'comparison rationale');
    requireValue(Array.isArray(item.propositions) && item.propositions.length >= 2, 'each comparison needs at least two propositions');
    requireValue(Array.isArray(item.discussionQuestions) && item.discussionQuestions.length > 0, 'discussion questions are required');
    for (const question of item.discussionQuestions) text(question, 'discussion question');
    for (const proposition of item.propositions) {
      propositionIds.push(proposition.id);
      draft(proposition, 'proposition');
      requireValue(sources.has(proposition.sourceId), 'proposition cites an unknown source');
      requireValue(EVIDENCE_KINDS.has(proposition.evidenceKind), 'unsupported evidence kind; excerpt silence is not not_specified');
      for (const field of ['text', 'tradition', 'locator', 'scopeNote']) text(proposition[field], `proposition ${field}`);
    }
  }
  unique(propositionIds, 'proposition id');
  return data;
}
