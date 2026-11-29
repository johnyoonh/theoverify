# Public-figure verification research workflow

Issue #39. Export the existing atlas dataset from TheoVerify.org; the exact JSON serialization used by the site is the corpus fingerprint. Do not copy primary texts into git. Prepare a local, rights-cleared JSON dataset (`schemaVersion: theoverify-shadow-v1`, `kind: public_research`, sourceVersion, atlasSha256, rows). Each row identifies an existing case/proposition/source, edition, proposition locator and SHA-256, task, and one to eight exact passage spans (id, sourceId, sourceEdition, locator, text, sha256, rightsStatus, rightsReference). Use only approved public-domain, licensed or permission-granted passages. The speaker task additionally requires the author's name and contextSpanIds pointing to actual hash-checked, rights-cleared source spans; it rejects non-personal sources and arbitrary unverified context.

The provider-independent module `src/evaluation/public-figure-shadow.mjs` exports `runShadow`. Plan mode is default and invokes nothing. Mock mode is limited to synthetic fixtures; local mode requires the public-research dataset and explicitly injected local providers. The injected function owns its egress; the runner cannot sandbox arbitrary JS, so use only trusted local implementations. No cloud routing is enabled. For fidelity, inject jev-ground Verifier-compatible functions, with per-engine config SHA-256 and expected model/rubric if supplied; for attribution use a separate typed verdict interface (endorses/rejects/reports/unclear). Never map contradiction mechanically into rejection or insufficient into reports. All outputs are draft, with sanitized evidence identifiers, hashes, uncertainty and error status, not source text or publication eligibility. Two-engine agreement and low margins are review signals only.

Start with the Wright final-vindication case from the live atlas; the existing metadata is NOT exact rights-cleared source text. No actual source or model result is included here. For source fidelity compare three-way NLI, Jev, AnyJev raw/L0 and dedicated binary grounding (binary non-support must not become contradiction). For attribution require discourse-aware, separately evaluated reasoning and human source review. Keep an explicit local/remote egress decision and bounded escalation; no automatic cloud fallback.

## Reviewed export

`src/reviewed-evidence.mjs` defines the shared `theoverify-reviewed-evidence-v1` format. It is intentionally not a converter from model results. An authenticated editorial process must independently assemble records from two qualified human source checks and resolved adjudication. Each record identifies corpus/case/proposition/source edition, locator and proposition SHA-256, source span locator and SHA-256, task, finding and dated opaque reviewer records. Only supported source-fidelity and explicit personal endorsement can be exported for the unchanged proposition; non-support/rejection/uncertainty requires correction or review rather than a public reviewed badge. Metadata validation does not authenticate humans, source bytes, or licensing. Publication still requires explicit review. The public projection removes reviewer IDs/qualifications and all model probabilities. The site must validate the same contract against its own current dataset fingerprint.

## Statistical design

The 50–100-row pilot is exploratory, not certification. For a one-sided 95% exact binomial upper bound below 5% with zero false accepts, at least 59 independent non-supported held-out items are required; additional errors or correlated paraphrases increase the requirement. Separate calibration and locked negative/challenge sets by proposition/family, report class-conditional denominators and intervals, and separately report representative prevalence and challenge-set results. Track false contradiction among truly supported items. Never score synthetic fixtures. See #12 and #4.

## Bounded reasoning portfolio

Mark injected engines with tier: baseline (default) or reasoning. Baselines run independently; disagreement, low margin, missing passage attribution, insufficient/unclear judgments, provider failure or discourse attribution can trigger the reasoning tier. maxReasoningCalls defaults to zero; count attempted calls, including errors, against the explicit budget. Generative reasoning providers may return probabilities:null; do not manufacture logits or confidence. The output still routes to human review, preserves separate engine results and never mutates the atlas. The local attribution adapter below implements the transport and typed contract; live model validation and the independently labeled benchmark remain follow-up work.

The Decider's sanitized answer-mass and rotation diagnostics are retained. A configurable low answer-mass threshold (default 0.05, an uncalibrated research heuristic) can trigger reasoning even if the conditional probabilities look confident. Each engine receives an independent cloned input.


## Local speaker-attribution adapter

Issue #41: `createLocalAttributionEngine` in `src/evaluation/local-speaker-attribution.mjs` uses the Ollama structured chat API with a pinned local model alias, manifest SHA-256 and exact runtime version. Install a rights-cleared model yourself and configure a trusted local-only Ollama process with cloud functionality disabled (OLLAMA_NO_CLOUD=1), bound to 127.0.0.1. Use a dedicated offline process with network egress disabled for stronger assurance. The adapter does not install or pull models, make cloud calls, or choose a default checkpoint. Use an explicit local alias with a tag, verify its manifest digest independently, and record the model license and quantization.

```js
import { createLocalAttributionEngine } from './src/evaluation/local-speaker-attribution.mjs';
import { runShadow } from './src/evaluation/public-figure-shadow.mjs';
const engine = createLocalAttributionEngine({
  model: 'review-judge:local-v1',
  modelDigest: process.env.REVIEWED_MODEL_DIGEST,
  runtimeVersion: process.env.REVIEWED_OLLAMA_VERSION,
});
// atlas and dataset are explicitly loaded, rights-cleared inputs.
const result = await runShadow({atlas,dataset,engines:[engine],mode:'local',maxReasoningCalls:1});
```

The adapter verifies the local version and manifest before and after generation, rejects remote model metadata, disallows redirects, uses one deadline and response/input caps, requests no truncation or context shifting, and rejects incomplete generation and invalid token counts. The exact runtime must be verified to honor truncate/shift and local-only settings; a manifest digest and loopback API are not runtime attestation, nor do returned token counts prove absence of truncation on older builds. Never run against an untrusted or cloud-proxy server. No model is selected or claimed accurate here.

The judge distinguishes personal endorsement, rejection, report and uncertainty; non-unclear outputs must cite supplied span IDs. Rationale is a constrained, evidence-linked code (for example other_view_reported or conditional_or_qualified) rather than free text that could leak source passages. The runner preserves the code, never raw model reasoning, and never promotes results beyond human review. Uncalibrated probabilities are not generated. The surrounding context is bound to actual source span IDs. All tests use synthetic text and mocked provider responses; hard-negative fixtures exercise transport and label boundaries, not model accuracy. A rights-reviewed local checkpoint, actual discourse challenge runs, two qualified independent human reviewers, adjudicated gold and leakage-aware splits remain required for empirical evaluation.
