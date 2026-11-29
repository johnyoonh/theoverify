import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createMapServer, parseMapListenOptions } from '../scripts/serve-map.mjs';
import { discussCase, validateDraft, validateQuestion } from '../src/map/discuss.mjs';

const selectedCase = { id: 'synthetic-case', question: 'Synthetic comparison?', propositions: [
  { id: 'draft-a', sourceId: 'source-a', text: 'Synthetic draft A', reviewStatus: 'draft_unreviewed' },
  { id: 'draft-b', sourceId: 'source-b', text: 'Synthetic draft B', reviewStatus: 'draft_unreviewed' },
] };
const catalog = { schemaVersion: 1, sources: [{ id: 'source-a' }, { id: 'source-b' }], cases: [selectedCase] };
const draft = { answer: 'A synthetic draft requiring human review.', citations: [{ propositionId: 'draft-a', sourceId: 'source-a' }] };
const providerResponse = value => new Response(JSON.stringify({ status: 'completed', output: [
  { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] },
] }), { status: 200 });

async function withServer(t, options = {}) {
  const server = createMapServer({ apiKey: '', catalog, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, post: body => fetch(`${base}/api/discuss`, {
    method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }) };
}

test('map is useful without a key and never calls the provider', async t => {
  let calls = 0;
  const { base, post } = await withServer(t, { fetchImpl: () => { calls++; throw new Error('must not run'); } });
  const status = await (await fetch(`${base}/api/status`)).json();
  assert.deepEqual(status, { enabled: false, provider: 'none', mode: 'draft_research' });
  const result = await post({ caseId: selectedCase.id, question: 'What should I compare?' });
  assert.equal(result.status, 503);
  assert.equal(calls, 0);
  assert.equal((await fetch(`${base}/data/maps/divine-embodiment.json`)).status, 200);
});

test('server rejects arbitrary paths, cross-origin calls, and unsupported methods', async t => {
  const { base } = await withServer(t);
  assert.equal((await fetch(`${base}/AGENTS.md`)).status, 404);
  assert.equal((await fetch(`${base}/src/map/discuss.mjs`)).status, 404);
  assert.equal((await fetch(`${base}/api/discuss`)).status, 405);
  assert.equal((await fetch(`${base}/api/discuss`, { method: 'POST', headers: { Origin: 'https://example.org', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await fetch(`${base}/api/discuss`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
});

test('server blocks hostile Host headers against localhost rebinding', async t => {
  const { server } = await withServer(t);
  const status = await new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: server.address().port, path: '/api/status', headers: { Host: 'attacker.example' } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(status, 403);
});

test('request validation rejects invalid cases, empty questions and oversized bodies', async t => {
  const { post } = await withServer(t);
  assert.equal((await post({ caseId: 'missing', question: 'Compare?' })).status, 400);
  assert.equal((await post({ caseId: selectedCase.id, question: ' ' })).status, 400);
  assert.equal((await post({ caseId: selectedCase.id, question: 'x'.repeat(1201) })).status, 400);
  assert.equal((await post({ caseId: selectedCase.id, question: 'x'.repeat(9000) })).status, 413);
  assert.throws(() => validateQuestion({ caseId: selectedCase.id, question: 'Compare?', sourceUrl: 'https://example.org' }, catalog));
});

test('model output must cite actual proposition/source pairs in the selected case', () => {
  assert.deepEqual(validateDraft(draft, selectedCase), draft);
  assert.throws(() => validateDraft({ ...draft, citations: [] }, selectedCase));
  assert.throws(() => validateDraft({ ...draft, citations: [{ propositionId: 'draft-a', sourceId: 'source-b' }] }, selectedCase));
  assert.throws(() => validateDraft({ ...draft, citations: [{ propositionId: 'invented', sourceId: 'source-a' }] }, selectedCase));
  assert.throws(() => validateDraft({ ...draft, reviewStatus: 'reviewed' }, selectedCase));
});

test('provider request uses only curated case data and returns provenance without secrets', async () => {
  let captured;
  const result = await discussCase({ question: 'Compare these drafts.', selectedCase, catalog, apiKey: 'synthetic-test-key',
    fetchImpl: async (url, options) => { captured = { url, options }; return providerResponse(draft); },
  });
  assert.equal(captured.url, 'https://api.openai.com/v1/responses');
  const request = JSON.parse(captured.options.body);
  assert.equal(request.store, false);
  assert.equal(request.text.format.strict, true);
  assert.equal(JSON.parse(request.input).evidence.case.id, selectedCase.id);
  assert.equal(result.reviewStatus, 'draft_unreviewed');
  assert.match(result.evidenceFingerprint, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(result).includes('synthetic-test-key'));
});

test('API refuses fabricated citations rather than presenting an answer', async t => {
  const { post } = await withServer(t, { apiKey: 'synthetic-test-key', fetchImpl: async () => providerResponse({ ...draft,
    citations: [{ propositionId: 'fabricated', sourceId: 'source-a' }],
  }) });
  const response = await post({ caseId: selectedCase.id, question: 'Compare?' });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.ok(!body.answer);
});

test('provider errors and incomplete results are redacted', async () => {
  for (const fetchImpl of [async () => { throw new Error('secret service details'); },
    async () => new Response('private provider message', { status: 401 }),
    async () => new Response(JSON.stringify({ status: 'incomplete', output: [] })),
  ]) {
    await assert.rejects(discussCase({ question: 'Compare?', selectedCase, catalog, apiKey: 'synthetic-test-key', fetchImpl }),
      error => error.status === 502 && !/secret|private provider|synthetic-test-key/.test(error.message));
  }
});

test('aborting a pending discussion cancels upstream fetch and releases inFlight', async t => {
  let aborted = false;
  let calls = 0;
  const { base } = await withServer(t, {
    apiKey: 'synthetic-test-key',
    fetchImpl: async (_url, options) => {
      calls++;
      if (calls === 1) {
        return await new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            aborted = true;
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          }, { once: true });
        });
      }
      return providerResponse(draft);
    },
  });
  const controller = new AbortController();
  const first = fetch(`${base}/api/discuss`, {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseId: selectedCase.id, question: 'First question?' }),
    signal: controller.signal,
  }).catch(error => error);
  await new Promise(resolve => setTimeout(resolve, 30));
  controller.abort();
  await first;
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(aborted, true);
  const second = await fetch(`${base}/api/discuss`, {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseId: selectedCase.id, question: 'Second question?' }),
  });
  assert.equal(second.status, 200);
});

test('provider schema constrains citations to exact proposition/source pairs', async () => {
  let capturedSchema;
  await discussCase({
    question: 'Compare these drafts.', selectedCase, catalog, apiKey: 'synthetic-test-key',
    fetchImpl: async (_url, options) => {
      capturedSchema = JSON.parse(options.body).text.format.schema;
      return providerResponse(draft);
    },
  });
  const variants = capturedSchema.properties.citations.items.anyOf;
  assert.equal(variants.length, 2);
  assert.deepEqual(variants[0].properties.propositionId.enum, ['draft-a']);
  assert.deepEqual(variants[0].properties.sourceId.enum, ['source-a']);
  assert.deepEqual(variants[1].properties.propositionId.enum, ['draft-b']);
  assert.deepEqual(variants[1].properties.sourceId.enum, ['source-b']);
});

test('whitespace API key is treated as unconfigured and empty PORT/HOST env falls back', async t => {
  const { base, post } = await withServer(t, { apiKey: '   \n' });
  const status = await (await fetch(`${base}/api/status`)).json();
  assert.deepEqual(status, { enabled: false, provider: 'none', mode: 'draft_research' });
  assert.equal((await post({ caseId: selectedCase.id, question: 'Compare?' })).status, 503);
  assert.deepEqual(parseMapListenOptions([], { PORT: '', HOST: '' }), { port: 4174, bindHost: '127.0.0.1' });
});
