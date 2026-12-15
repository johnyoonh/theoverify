import { invariant } from './contract.mjs';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const entry of Object.values(value)) {
      if (entry && typeof entry === 'object' && !Object.isFrozen(entry)) {
        deepFreeze(entry);
      }
    }
  }
  return value;
}

export const PROVIDER_IDS = Object.freeze(['liquid', 'gemini', 'openai', 'jev']);

export const SMOKE_CAPS = deepFreeze({
  maxRequestsByProvider: {
    liquid: 2,
    gemini: 2,
    openai: 2,
    jev: 1,
  },
  maxEstimatedTokens: 20_000,
  maxEstimatedCostUsd: 0.01,
  allowedRights: ['synthetic_non_gold'],
});

export const PROVIDERS = deepFreeze({
  liquid: {
    id: 'liquid',
    label: 'Liquid AI Decisions',
    apiKeyEnv: 'LIQUID_API_KEY_JEVGROUND',
    endpoint: 'https://api.liquid.ai/decisions/v1/systemone',
    allowedModels: ['d1.3-ultra'],
    defaultModel: 'd1.3-ultra',
    usdPerMillionEstimatedTokens: 0.042,
    usdPer1000EstimatedTokens: 0.000042,
    requiresProbabilities: true,
    allowsUnreturnedModelIdentity: false,
    endpointSource: 'Liquid AI System One Decisions API (2026-12-15)',
    pricingSource: 'Liquid AI console d1.3-ultra list price ($0.042/1M input tokens, 2026-12-15)',
    retentionNote: 'Liquid AI marked ZDR in console; $2 trial credit through Dec 14, 2027, auto-reload off',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini Decisions',
    apiKeyEnv: 'GEMINI_API_KEY_JEVGROUND',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/decisions',
    allowedModels: ['gemini-decision-1'],
    defaultModel: 'gemini-decision-1',
    usdPerMillionEstimatedTokens: 0.10,
    usdPer1000EstimatedTokens: 0.0001,
    requiresProbabilities: true,
    allowsUnreturnedModelIdentity: true,
    endpointSource: 'Google AI Studio Decisions API (2026-12-15)',
    pricingSource: 'Google Gemini Decisions paid list price ($0.10/1M input tokens, 2026-12-15); used in estimator even on free tier',
    retentionNote: 'Gemini free tier (project JevGround); verify Decisions availability and retention before authorizing',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI Decisions',
    apiKeyEnv: 'OPENAI_API_KEY_JEVGROUND',
    endpoint: 'https://api.openai.com/v1/decisions',
    allowedModels: ['gpt-6-luna'],
    defaultModel: 'gpt-6-luna',
    usdPerMillionEstimatedTokens: 0.10,
    usdPer1000EstimatedTokens: 0.0001,
    requiresProbabilities: true,
    allowsUnreturnedModelIdentity: false,
    endpointSource: 'OpenAI Decisions API reference (2026-12-15)',
    pricingSource: 'OpenAI Decisions uncached input list price ($0.10/1M tokens, 2026-12-15)',
    retentionNote: 'OpenAI Decisions API (project JevGround, restricted Decisions Write key); review retention and org cap before authorizing',
  },
  jev: {
    id: 'jev',
    label: 'TypeSafe Jev',
    apiKeyEnv: 'TYPESAFE_API_KEY',
    endpoint: 'https://api.typesafe.ai',
    modelPattern: /^jev-\d+(?:\.\d+)+$/,
    requiresProbabilities: true,
    allowsUnreturnedModelIdentity: false,
    endpointSource: 'johnyoonh/jev-ground @ 6e7d386 (2026-12-15)',
    pricingSource: 'Caller-reviewed per-1K estimate via JEV_USD_PER_1000_ESTIMATED_TOKENS (2026-12-15)',
    retentionNote: 'TypeSafe API; confirm retention policy and account spend cap per run',
  },
});

export function resolveProviderSpec(providerId, model) {
  invariant(typeof providerId === 'string' && Object.hasOwn(PROVIDERS, providerId), 'unsupported provider');
  const spec = PROVIDERS[providerId];
  invariant(typeof model === 'string' && model.trim() !== '', 'pinned model required');
  if (spec.modelPattern) {
    invariant(spec.modelPattern.test(model), 'pin exact available model');
  } else {
    invariant(Array.isArray(spec.allowedModels) && spec.allowedModels.includes(model), 'unlisted provider model');
  }
  return spec;
}
