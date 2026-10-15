import { parsePaste } from '/src/intake/parse.mjs';
import { createIntakePreview } from '/src/intake/report.mjs';

const form = document.getElementById('intake-form');
const input = document.getElementById('paste-content');
const sourceSelect = document.getElementById('source-type');
const results = document.getElementById('results');
const clearButton = document.getElementById('clear');

function element(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text; // NEVER interpret pasted HTML
  if (className) el.className = className;
  return el;
}

function showError(message) {
  results.replaceChildren(element('p', message, 'error'));
  results.hidden = false;
}

form.addEventListener('submit', event => {
  event.preventDefault();
  let report;
  try {
    const parsed = parsePaste({ text: input.value, sourceType: sourceSelect.value });
    report = createIntakePreview(parsed);
  } catch (error) {
    showError(error.message ?? 'Unable to parse input.');
    return;
  }
  const heading = element('h2', 'Structure preview — not theological verification');
  const notice = element('p', report.segments.length + ' text segments identified. No source, doctrinal or safeguarding claims have been assessed.', 'notice');
  const summary = element('p', Object.entries(report.breakdown).map(([kind, count]) => kind.replaceAll('_', ' ') + ': ' + count).join(' · '));
  const list = element('ol', undefined, 'segments');
  for (const segment of report.segments) {
    const item = element('li');
    const speaker = segment.speaker === null ? 'Speaker not established' : 'Pasted label: ' + segment.speaker + ' (unverified)';
    item.append(
      element('p', speaker + ' · line ' + segment.span.line + ' · ' + segment.kind.replaceAll('_', ' '), 'segment-meta'),
      element('blockquote', segment.text),
      element('p', 'Not verified. Speaker endorsement, doctrinal consistency and potential coercion require additional evidence and review.', 'segment-note'),
    );
    list.append(item);
  }
  results.replaceChildren(heading, notice, summary, list);
  results.hidden = false;
});

clearButton.addEventListener('click', () => {
  form.reset();
  input.value = '';
  results.replaceChildren();
  results.hidden = true;
  input.focus();
});
