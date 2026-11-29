const $ = (id) => document.getElementById(id);
const evidenceLabels = Object.freeze({ explicit: 'Explicit statement', interpretive: 'Interpretation', insufficient: 'Limited evidence' });
const categoryLabels = Object.freeze({ interpretive: 'Interpretation required', difference: 'Different formulations', common_ground: 'Limited common ground' });
const state = { data: null, selectedId: null, selectedProposition: null, aiEnabled: false, busy: false, request: null, requestNumber: 0, answer: null };
let toastTimer;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function sourceFor(id) { return state.data.sources.find((source) => source.id === id); }
function currentCase() { return state.data.cases.find((item) => item.id === state.selectedId); }
function safeSourceUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; } catch { return null; }
}
function showToast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}

function renderNavigation() {
  const query = $('case-search').value.trim().toLocaleLowerCase();
  const cases = state.data.cases.filter((item) => [item.title, item.question, item.topic, item.summary].join(' ').toLocaleLowerCase().includes(query));
  $('case-list').replaceChildren();
  $('case-count').textContent = String(cases.length);
  $('no-cases').hidden = cases.length > 0;
  for (const item of cases) {
    const button = element('button', 'case-button');
    button.type = 'button';
    button.setAttribute('aria-current', String(item.id === state.selectedId));
    button.append(element('span', 'case-number', item.topic), element('strong', '', item.title), element('span', 'case-category', categoryLabels[item.comparison.kind] ?? item.comparison.label));
    button.addEventListener('click', () => {
      if (state.selectedId !== item.id) location.hash = `case=${encodeURIComponent(item.id)}`;
    });
    $('case-list').append(button);
  }
}

function renderSource(proposition) {
  const source = sourceFor(proposition.sourceId);
  if (!source) return;
  state.selectedProposition = proposition.id;
  for (const button of document.querySelectorAll('.proposition-node')) button.setAttribute('aria-pressed', String(button.dataset.propositionId === proposition.id));
  const body = element('div', 'source-body');
  body.append(element('p', 'source-tradition', proposition.tradition), element('h3', '', source.title), element('p', 'source-meta', proposition.locator));
  body.append(element('p', 'source-caption', 'ORIGINAL PARAPHRASE · DRAFT'), element('p', 'source-statement', proposition.text), element('div', 'source-rule'));
  const details = element('div', 'source-details-block');
  details.append(element('p', 'source-note-label', 'What this establishes'), element('p', 'source-note', proposition.scopeNote));
  details.append(element('p', 'source-note-label', 'Edition & source scope'), element('p', 'source-note', source.edition), element('p', 'source-note', source.scopeNote));
  const url = safeSourceUrl(source.url);
  if (url) {
    const link = element('a', 'source-link', 'Read the primary source');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    details.append(link);
  }
  details.append(element('p', 'source-review', 'Draft, awaiting qualified human review. A citation is not a review endorsement.'));
  body.append(details);
  $('source-detail').replaceChildren(body);
}

function setCaseFromHash() {
  if (!state.data) return;
  const hash = location.hash.slice(1);
  const requested = new URLSearchParams(hash).get('case');
  if (!requested && hash && state.selectedId) return;
  const item = state.data.cases.find((candidate) => candidate.id === requested) ?? state.data.cases[0];
  if (item.id === state.selectedId) return;
  state.request?.abort();
  state.requestNumber += 1;
  state.busy = false;
  state.answer = null;
  state.selectedId = item.id;
  $('ai-answer').hidden = true;
  $('ai-answer').replaceChildren();
  $('research-question').value = '';
  syncAiControls();
  $('case-topic').textContent = item.topic;
  $('case-title').textContent = item.title;
  $('case-summary').textContent = item.summary;
  $('map-question').textContent = item.question;
  $('comparison-label').textContent = item.comparison.label;
  $('comparison-rationale').textContent = item.comparison.rationale;
  $('comparison-node').dataset.kind = item.comparison.kind;
  document.title = `${item.title} — TheoVerify`;
  $('proposition-nodes').replaceChildren();
  for (const proposition of item.propositions) {
    const button = element('button', 'proposition-node');
    button.type = 'button';
    button.dataset.propositionId = proposition.id;
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-controls', 'source-detail');
    const footer = element('span', 'node-footer');
    footer.append(element('span', `evidence-tag ${proposition.evidenceKind}`, evidenceLabels[proposition.evidenceKind] ?? 'Limited evidence'), element('span', 'node-locator', proposition.locator));
    button.append(element('span', 'tradition-label', proposition.tradition), element('span', 'proposition-text', proposition.text), footer);
    button.addEventListener('click', () => renderSource(proposition));
    $('proposition-nodes').append(button);
  }
  renderSource(item.propositions[0]);
  renderDiscussionQuestions();
  renderNavigation();
  if (requested && requested !== item.id) showToast('That case is unavailable. The first case is shown.');
}

function renderDiscussionQuestions() {
  const item = currentCase();
  if (!item) return;
  $('discussion-questions').replaceChildren();
  for (const question of item.discussionQuestions) {
    const li = element('li');
    if (state.aiEnabled) {
      const button = element('button', 'discussion-question', question);
      button.type = 'button';
      button.title = 'Use this question in the research assistant';
      button.addEventListener('click', () => { $('research-question').value = question; $('research-question').focus(); });
      li.append(button);
    } else li.textContent = question;
    $('discussion-questions').append(li);
  }
}

function syncAiControls() {
  $('research-question').disabled = !state.aiEnabled || state.busy;
  $('ask-button').disabled = !state.aiEnabled || state.busy;
  $('ask-button').textContent = state.busy ? 'Researching…' : 'Ask with AI';
}

async function configureAi() {
  try {
    let status;
    if (globalThis.THEOVERIFY_OFFLINE) status = { enabled: false };
    else {
      const response = await fetch('/api/status', { cache: 'no-store' });
      if (!response.ok) throw new Error('Status unavailable');
      status = await response.json();
    }
    state.aiEnabled = status.enabled === true;
    $('ai-status').textContent = state.aiEnabled ? 'Draft assistant ready' : 'Optional · not connected';
    $('ai-status').classList.toggle('active', state.aiEnabled);
    $('ai-help').textContent = state.aiEnabled ? 'AI drafts require your source review.' : globalThis.THEOVERIFY_OFFLINE ? 'Local map · AI requires the server.' : 'Start the server with an AI provider key to enable research questions. The map works without one.';
  } catch {
    state.aiEnabled = false;
    $('ai-status').textContent = 'Assistant unavailable';
    $('ai-help').textContent = 'The evidence map and discussion brief remain available.';
  }
  syncAiControls();
  if (state.data) renderDiscussionQuestions();
}

function renderAnswer(result, item, question) {
  const container = $('ai-answer');
  container.replaceChildren(element('p', 'answer-heading', 'AI DRAFT · VERIFY AGAINST THE ORIGINAL SOURCES'), element('p', 'answer-text', result.answer));
  const citations = element('div', 'answer-citations');
  const validCitations = [];
  for (const citation of Array.isArray(result.citations) ? result.citations : []) {
    const proposition = item.propositions.find((candidate) => candidate.id === citation.propositionId && candidate.sourceId === citation.sourceId);
    if (!proposition || validCitations.some((c) => c.propositionId === proposition.id)) continue;
    validCitations.push(citation);
    const button = element('button', '', proposition.locator);
    button.type = 'button';
    button.addEventListener('click', () => { renderSource(proposition); $('source-heading').scrollIntoView({ block: 'nearest' }); });
    citations.append(button);
  }
  if (citations.childElementCount) container.append(citations);
  else container.append(element('p', 'source-note', 'No validated source references were returned. Treat this answer as unsupported.'));
  container.hidden = false;
  state.answer = { question, answer: result.answer, citations: validCitations, provider: result.provider, model: result.model, requestedModel: result.requestedModel, evidenceFingerprint: result.evidenceFingerprint, evidenceBasis: result.evidenceBasis, rubricVersion: result.rubricVersion };
}

async function askQuestion(event) {
  event.preventDefault();
  if (!state.aiEnabled || state.busy) return;
  const question = $('research-question').value.trim();
  if (!question) { $('research-question').focus(); return; }
  const item = currentCase();
  const requestNumber = ++state.requestNumber;
  const controller = new AbortController();
  state.request = controller;
  state.busy = true;
  state.answer = null;
  syncAiControls();
  $('ai-answer').replaceChildren(element('p', 'source-note', 'Preparing a draft from this case’s summaries…'));
  $('ai-answer').hidden = false;
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch('/api/discuss', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caseId: item.id, question }), signal: controller.signal });
    let result = {};
    try { result = await response.json(); } catch { result = {}; }
    if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'The research assistant could not complete this request.');
    if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('The provider returned no usable draft.');
    if (requestNumber === state.requestNumber) renderAnswer(result, item, question);
  } catch (error) {
    if (requestNumber === state.requestNumber) {
      $('ai-answer').replaceChildren(element('p', 'answer-error', error.name === 'AbortError' ? 'The request timed out. Try a shorter question.' : error.message));
      $('ai-answer').hidden = false;
    }
  } finally {
    clearTimeout(timeout);
    if (requestNumber === state.requestNumber) { state.busy = false; state.request = null; syncAiControls(); }
  }
}

function discussionBrief() {
  const item = currentCase();
  const sources = [...new Set(item.propositions.map((p) => p.sourceId))].map(sourceFor);
  const lines = [
    '# TheoVerify — Discussion brief', '', `## ${item.question}`, '',
    '**Status: draft_unreviewed.** Original paraphrases and editorial comparisons have not received the two independent qualified human source checks required by TheoVerify.', '',
    item.summary, '', '## Evidence map', '',
  ];
  for (const proposition of item.propositions) lines.push(`### ${proposition.tradition}`, '', proposition.text, '', `Evidence: ${evidenceLabels[proposition.evidenceKind] ?? 'Limited evidence'}. Review: draft_unreviewed.`, `Source: ${proposition.locator}`, `URL: ${sourceFor(proposition.sourceId)?.url ?? 'Unavailable'}`, '', `Scope: ${proposition.scopeNote}`, '');
  lines.push(`## ${item.comparison.label}`, '', item.comparison.rationale, '', 'Comparison status: draft_unreviewed.', '', '## Questions for conversation', '');
  item.discussionQuestions.forEach((question, index) => lines.push(`${index + 1}. ${question}`));
  lines.push('', '## Source editions and limits', '');
  sources.forEach((source) => lines.push(`- ${source.title} — ${source.edition}`, `  ${source.url}`, `  ${source.scopeNote}`, ''));
  if (state.answer) {
    lines.push('## Optional AI research draft — not source-verified', '', `Question: ${state.answer.question}`, '', state.answer.answer, '', `Provider: ${state.answer.provider ?? 'unspecified'}; model: ${state.answer.model ?? 'unspecified'}; requested model: ${state.answer.requestedModel ?? 'unspecified'}.`, `Rubric version: ${state.answer.rubricVersion ?? 'unspecified'}.`, `Evidence SHA-256: ${state.answer.evidenceFingerprint ?? 'unspecified'}.`, `Evidence basis: ${state.answer.evidenceBasis ?? 'Curated draft summaries only; original source texts were not provided.'}`, '', 'References returned by the model:');
    if (state.answer.citations.length) state.answer.citations.forEach((citation) => { const p = item.propositions.find((p) => p.id === citation.propositionId); lines.push(`- ${p.locator}: ${sourceFor(p.sourceId).url}`); });
    else lines.push('- None validated. Treat the answer as unsupported.');
    lines.push('', 'AI used the draft summaries above, not the original source texts. Its citations are pointers, not proof that the answer is correct.', '');
  }
  lines.push('## Method', '', state.data.methodNote, '', `Collection: ${state.data.id}; schema ${state.data.schemaVersion}; source-check date ${state.data.sourceCheckedOn}.`, '', 'Comparison supports human discernment. It is not a judgment of a person’s faith, salvation, church membership, or the truth of a tradition.', '');
  return lines.join('\n');
}

function exportBrief() {
  const blob = new Blob([discussionBrief()], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = element('a');
  link.href = url;
  link.download = `theoverify-${state.selectedId}-discussion.md`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  showToast('Discussion brief exported with source links and review notes.');
}

$('case-search').addEventListener('input', () => { if (state.data) renderNavigation(); });
$('question-form').addEventListener('submit', askQuestion);
$('export-brief').addEventListener('click', exportBrief);
$('copy-brief').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(discussionBrief()); showToast('Discussion brief copied with its sources.'); }
  catch { showToast('Clipboard access is unavailable here. Use Export discussion brief.'); }
});
window.addEventListener('hashchange', setCaseFromHash);
window.addEventListener('pagehide', () => state.request?.abort());

async function initialize() {
  try {
    let data = globalThis.THEOVERIFY_DATA;
    if (!data) {
      const response = await fetch('/data/maps/divine-embodiment.json', { cache: 'no-store' });
      if (!response.ok) throw new Error('The evidence collection could not be loaded.');
      data = await response.json();
    }
    if (!Array.isArray(data.cases) || !data.cases.length || !Array.isArray(data.sources)) throw new Error('The evidence collection is incomplete.');
    state.data = data;
    $('collection-version').textContent = `Collection v${data.schemaVersion}`;
    $('loading').hidden = true;
    $('workspace').hidden = false;
    setCaseFromHash();
    await configureAi();
  } catch (error) {
    $('loading').hidden = true;
    $('load-error').textContent = `${error.message} Start the local map server and reload this page.`;
    $('load-error').hidden = false;
  }
}

initialize();
