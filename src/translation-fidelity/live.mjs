import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JEV_REVISION, hash, digest, invariant } from './contract.mjs';
import { liveProvenance } from './verify.mjs';
import { PROVIDERS, SMOKE_CAPS, resolveProviderSpec } from './providers.mjs';

// Only the actual factory can register a live session; injected test verifiers
// cannot acquire a live label through the report or execution entry point.
const sessions = new WeakSet();
export const isLiveSession = session => sessions.has(session);
const defaultDir = fileURLToPath(new URL('../../../jev-ground/', import.meta.url));
const numericAny = (env, names) => {
  const raw = names.map(name => env[name]).find(v => typeof v === 'string' && v.trim() !== '');
  invariant(raw !== undefined && Number.isFinite(Number(raw)) && Number(raw) > 0, 'missing budget configuration');
  return Number(raw);
};
async function fingerprintBuild(dir) {
  async function walk(relative) {
    const entries = await readdir(join(dir, relative), { withFileTypes: true });
    const files = [];
    for (const entry of entries.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
      const path = relative + '/' + entry.name;
      invariant(entry.isDirectory() || entry.isFile(), 'unexpected build entry');
      if (entry.isDirectory()) files.push(...await walk(path));
      else files.push([path, hash(await readFile(join(dir,path), 'utf8'))]);
    }
    return files;
  }
  return digest(await walk('dist'));
}
export async function createLiveSession({
  env = process.env,
  provider,
  model,
  maxRequests,
  live,
  rights,
  smoke = false,
  transport,
}) {
  invariant(live === true && env.THEOVERIFY_LIVE_AUTHORIZATION === 'recipient-retention-spend-reviewed',
    'live authorization missing');
  const providerId = provider ?? (typeof env.DECISION_PROVIDER === 'string' && env.DECISION_PROVIDER.trim() !== ''
    ? env.DECISION_PROVIDER.trim() : 'liquid');
  invariant(Object.hasOwn(PROVIDERS, providerId), 'unsupported provider');
  const providerSpec = PROVIDERS[providerId];
  const requestedModel = model ?? (providerSpec.id === 'jev'
    ? env.JEV_MODEL
    : (env.DECISION_MODEL ?? providerSpec.defaultModel));
  const spec = resolveProviderSpec(providerSpec.id, requestedModel);
  const apiKey = env[spec.apiKeyEnv];
  invariant(typeof apiKey === 'string' && apiKey.trim() !== '', 'missing key');

  let maxEstimatedCostUsd;
  let maxEstimatedTokens;
  if (smoke) {
    invariant(SMOKE_CAPS.allowedRights.includes(rights), 'smoke allows synthetic_non_gold only');
    invariant(Number.isSafeInteger(maxRequests) && maxRequests > 0 &&
      maxRequests <= SMOKE_CAPS.maxRequestsByProvider[spec.id], 'smoke requires bounded requests');
    maxEstimatedCostUsd = SMOKE_CAPS.maxEstimatedCostUsd;
    maxEstimatedTokens = SMOKE_CAPS.maxEstimatedTokens;
  } else {
    invariant(['synthetic_non_gold','original_cleared','explicitly_cleared'].includes(rights),
      'live authorization missing');
    invariant(Number.isSafeInteger(maxRequests) && maxRequests > 0 && maxRequests <= 60,
      'explicit bounded attempts required');
    maxEstimatedCostUsd = numericAny(env, ['DECISION_MAX_ESTIMATED_USD', 'JEV_MAX_ESTIMATED_USD']);
    maxEstimatedTokens = numericAny(env, ['DECISION_MAX_ESTIMATED_TOKENS', 'JEV_MAX_ESTIMATED_TOKENS']);
  }

  const dir = resolve(env.JEV_GROUND_DIR || defaultDir);
  const git = args => execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8', stdio: ['ignore','pipe','ignore']
  }).trim();
  invariant(git(['rev-parse','HEAD']) === JEV_REVISION && git(['status','--porcelain','--untracked-files=no']) === '',
    'pinned clean jev-ground checkout required');
  const pkg = JSON.parse(await readFile(join(dir,'package.json'), 'utf8'));
  invariant(pkg.name === 'jev-ground' && pkg.version === '0.1.0', 'unexpected dependency');
  // Only import the reviewed local build of the pinned checkout. No npm install,
  // shell download, or provider request is triggered by the default local path.
  const buildFingerprint = await fingerprintBuild(dir);
  const {
    JevVerifier,
    HostedDecisionVerifier,
    ProviderCallBudget,
    JEV_RUBRIC_FINGERPRINT,
    HOSTED_DECISION_RUBRIC_FINGERPRINT,
  } = await import(pathToFileURL(join(dir,'dist/index.js')).href);
  const budget = new ProviderCallBudget({
    maxRequests, maxEstimatedCostUsd, maxEstimatedTokens, maxWallClockMs: 120000,
  });

  if (spec.id === 'jev') {
    const usdPer1000 = numericAny(env, ['JEV_USD_PER_1000_ESTIMATED_TOKENS']);
    const provenance = liveProvenance({
      backend: 'jev', model: requestedModel, rubricFingerprint: JEV_RUBRIC_FINGERPRINT, buildFingerprint,
    });
    const verifier = new JevVerifier({ model: requestedModel, apiKey,
      beforeRequest: info => {
        // Approximate input and reserve output allowance per question.
        // Not a provider billing cap. Account-side spend limit is required.
        const estimatedTokens = Math.ceil(info.payloadChars / 4) + info.questionCount * 128;
        budget.reserve({ estimatedTokens, estimatedCostUsd: estimatedTokens * usdPer1000 / 1000 });
      }
    });
    const session = Object.freeze({ verifier, provenance: Object.freeze(provenance), budget });
    sessions.add(session);
    return session;
  }

  // Pricing and endpoints for liquid/gemini/openai hosted decision adapters are frozen in providers.mjs.
  const provenance = liveProvenance({
    backend: spec.id, model: requestedModel, rubricFingerprint: HOSTED_DECISION_RUBRIC_FINGERPRINT, buildFingerprint,
  });
  const verifier = new HostedDecisionVerifier({
    provider: spec.id,
    model: requestedModel,
    apiKey,
    live: true,
    budget,
    usdPerMillionEstimatedTokens: spec.usdPerMillionEstimatedTokens,
    ...(transport ? { transport } : {}),
  });
  const session = Object.freeze({ verifier, provenance: Object.freeze(provenance), budget });
  sessions.add(session);
  return session;
}
