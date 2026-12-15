import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JEV_REVISION, hash, digest, invariant } from './contract.mjs';
import { liveProvenance } from './verify.mjs';

// Only the actual factory can register a live session; injected test verifiers
// cannot acquire a live label through the report or execution entry point.
const sessions = new WeakSet();
export const isLiveSession = session => sessions.has(session);
const defaultDir = fileURLToPath(new URL('../../../jev-ground/', import.meta.url));
const numeric = (env, name) => {
  invariant(typeof env[name] === 'string' && env[name].trim() !== '' &&
    Number.isFinite(Number(env[name])) && Number(env[name]) > 0, 'missing budget configuration');
  return Number(env[name]);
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
export async function createLiveSession({ env = process.env, maxRequests, live, rights }) {
  invariant(live === true && env.THEOVERIFY_LIVE_AUTHORIZATION === 'recipient-retention-spend-reviewed' &&
    ['synthetic_non_gold','original_cleared','explicitly_cleared'].includes(rights), 'live authorization missing');
  invariant(typeof env.TYPESAFE_API_KEY === 'string' && env.TYPESAFE_API_KEY.trim(), 'missing key');
  const model = env.JEV_MODEL;
  invariant(typeof model === 'string' && /^jev-\d+(?:\.\d+)+$/.test(model), 'pin exact available model');
  invariant(Number.isSafeInteger(maxRequests) && maxRequests > 0 && maxRequests <= 60, 'explicit bounded attempts required');
  const maxEstimatedCostUsd = numeric(env, 'JEV_MAX_ESTIMATED_USD');
  const usdPer1000 = numeric(env, 'JEV_USD_PER_1000_ESTIMATED_TOKENS');
  const maxEstimatedTokens = numeric(env, 'JEV_MAX_ESTIMATED_TOKENS');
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
  const { JevVerifier, ProviderCallBudget, JEV_RUBRIC_FINGERPRINT } =
    await import(pathToFileURL(join(dir,'dist/index.js')).href);
  const provenance = liveProvenance({ model, rubricFingerprint: JEV_RUBRIC_FINGERPRINT, buildFingerprint });
  const budget = new ProviderCallBudget({ maxRequests, maxEstimatedCostUsd, maxEstimatedTokens,
    maxWallClockMs: 120000 });
  const verifier = new JevVerifier({ model, apiKey: env.TYPESAFE_API_KEY,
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
