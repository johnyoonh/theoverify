# Local translation fidelity bridge — #48 / #49

Research prototype, not theological truth, native-language validation, membership,
denominational similarity, spiritual-maturity scoring, or release approval. Source
fidelity and confessional comparison are separate; the latter is always null here.
Every candidate begins draft_unreviewed. No synthetic fixture is gold or used to
measure accuracy. No AI or provider result can promote human review.

## Offline, Node 22 (no dependencies, keys, or network)

    npm ci
    npm run check
    mkdir -p reports/private
    npm run fidelity:demo -- reports/private/fidelity-demo

Open reports/private/fidelity-demo/report.html in a fresh offline browser. The
one-command demo produces request.json, report.json and report.html in a new
directory (mode 0700; files mode 0600 on POSIX). Controls are original English
sentences with deliberate negation, actor/attribution and omission faults, plus
a missing-back case. The RTL target is placeholder text, not a native translation.
The recorded semantic findings are canned OFFLINE FIXTURE results, not Jev.
The report can be cleared; browser preview never sends data or saves browser
state. Generated JSON/HTML files explicitly contain source text, so keep private,
delete when no longer needed, never commit them, and do not share confidential
or identifying input. Clear does not erase files or guarantee memory erasure.
Use only original/synthetic or authorized sanitized text in handoffs.

    node src/translation-fidelity/cli.mjs --input request.json --output report.json
    node src/translation-fidelity/report-cli.mjs --input report.json --output report.html

Output paths must not exist. Malformed arguments/schema/hash or failed output
exit 1 without raw logs. Live blocked/unavailable/abstained exits 2 with report
where possible. Local mode is default and performs no network IO. No local
heuristic is semantic proof, and no finding does not mean verified correct.
No automatic fallback, caching, model tool execution, or persistent raw logging.
Offline report replays a versioned report without invoking the verifier. It
checks schema, hashes, spans, local diagnostics and execution provenance; this
is integrity/consistency validation, not a signed authenticity proof.

## Frozen v1 request and report

Schema ID: theoverify.translation-fidelity.v1. See
[request schema](../schemas/translation-fidelity-request.v1.json) and runtime
validators in contract.mjs and report.mjs (authoritative cross-field checks).
Opaque asset_id and segment_id (ASCII letters/numbers/underscore/hyphen, 1–64);
locale exactly ps-AF for diagnostics; valid other locale abstains. Each segment
has source, target, back_translation (null or blank means missing), start_ms,
end_ms, control (actual, faithful_control, injected_fault), and hashes.
Rights must be synthetic_non_gold, original_cleared, explicitly_cleared or
local_only. No speaker identities, filesystem paths, URLs or provider secrets
in metadata. Hash each original, well-formed Unicode string as exact UTF-8
SHA-256 lowercase hex; no trimming, normalization, newline rewriting or BOM
insertion. Hash null back-translation as null. Request/response lineage hashes
are SHA-256 over the emitted JSON.stringify UTF-8 representation (property
order is part of this v1 representation). Offsets are zero-based half-open
Unicode code points, not JS UTF-16 indices; Python slicing uses the same units.
Input cap 1 MB, 30 segments, 6,000 code points per string, 16 supplied candidate
frames per direction. Keep exact source and back-translation separately.

Optional source_claims/back_claims are sorted, nonoverlapping exact span
objects {start,end}. Supply independently prepared atomic attributed
propositions with their full negation, speaker, quotation, modality and locator
scope. Without frames, the whole segment is a conservative candidate; there is
no automatic atomic theological parsing or speaker authentication. Frames do
not certify completeness. Do not use fragmentary/ambiguous frames to infer
agreement or disagreement about the rest of the segment. Evidence is the
complete opposite segment, bounded by input limits, not truncated. Forward
source_to_back checks omissions/contradiction; reverse back_to_source checks
additions/contradiction. A missing/invalid independent back-translation or
unsupported locale cannot pass. Local diagnostic codes/spans are separate from
per-claim semantic verdicts. Insufficient means evidence neither establishes nor
directly contradicts the claim; unavailable means no verdict, NOT insufficient
judgment. Results without attributable evidence, invalid probabilities, wrong
claim/evidence ID, wrong model/rubric, cache hit or provider failure fail closed.
No aggregate approval.

Report fields: schema_version, request, request_hash, method, source_registry
(version and exact registry file fingerprint), semantic_mode (requested
execution: not_requested/offline_fixture/live/unavailable), provenance,
execution (attempt reservations, elapsed latency only on live path, actual
cost null unless available in a future validated provider usage contract),
review, release_blocked=true, confessional_comparison=null, segments. Each
segment includes local {status,abstention,findings}, semantic findings, review
and release/confessional fields. Each semantic finding records direction,
claim_id, claim_field, claim span, supplied evidence spans/IDs, extraction,
execution, verdict (supported/contradicted/insufficient or null when unavailable),
attributed_evidence, probabilities and confidence (null if absent), uncertainty,
review, request_hash and response_hash (null for unavailable). The model
fingerprint is a hash of resolved pinned model identity, not weights;
rubric fingerprint is upstream's exact rubric hash; checkpoint fingerprint
is the hash of the local built dist tree, not model weights. Dependency revision
is independently pinned. Provider scores are uncalibrated. Source registry
identity is not used as theological evidence for translation.

The viewer displays local markers beside semantic findings in both directions,
with exact excerpts, uncertainty, RTL text, source hashes and human-review
status. Native and theological reviews are pending by default. Raw provider reports must
remain draft_unreviewed; the optional viewer overlay below displays reviewed
only with two distinct editor-trusted signatures. Review and release remain
the downstream human workflow. The report is offline, CSP network-denied,
uses textContent and escapes script-breaking JSON. No external assets.

### Optional human-review overlay (not automated approval)

An authorized human editor may provide two private JSON files:

    npm run fidelity:report -- --input report.json --output reviewed-view.html --human-attestations attestations.json --editor-trust trust.json

Both use schema_version theoverify.human-review.v1. The trust file has a
reviewers array of reviewer_id, role (native or theology), qualification,
public_key_pem (Ed25519 SPKI public key) and editor_verified=true. The editor
must actually authenticate the qualified humans, their distinct identities and
keys, source checks and issue resolution per REVIEW_PROTOCOL. Never accept a
trust file from a model, report producer or untrusted third party.

The attestations file has an attestations array. Each record contains
report_hash (SHA-256 of JSON.stringify of the exact report), segment_id, role,
reviewer_id, reviewed_on (ISO date), source_checked=true, decision=reviewed,
signature (canonical base64 Ed25519 signature). Sign the UTF-8 JSON.stringify
array [schema_version, report_hash, segment_id, role, reviewer_id, reviewed_on,
source_checked, decision] using the reviewer's private key outside TheoVerify.
No private keys belong in this project. A stale, malformed or invalid
signature is rejected; a single valid role remains draft_unreviewed. Two
distinct qualified editor-trusted keys and roles are required for reviewed.
The overlay shows statuses only and omits reviewer identifiers and keys.
Cryptography authenticates the trusted key, not human qualifications or the
truth of the review; this remains an independent editorial responsibility.
The original report stays unreviewed and release_blocked=true; the viewer
never grants release or claims scholarly peer review. No real attestations
are included; unit tests generate disposable synthetic keys solely to test
the workflow.

## Shared upstream live adapter (explicit opt-in)

Pin: johnyoonh/jev-ground @ 6e7d386b767c6043f37b862b7e36d0fc9075acd2
(version 0.1.0). Use a separate sibling checkout, with its own pinned lockfile
and build; no extra dependencies for offline TheoVerify. From the parent:

    git clone https://github.com/johnyoonh/jev-ground.git
    cd jev-ground
    git checkout --detach 6e7d386b767c6043f37b862b7e36d0fc9075acd2
    npm ci && npm test && npm run build
    cd ../theoverify

Optionally set JEV_GROUND_DIR to the trusted local checkout. The loader checks
the Git revision and tracked cleanliness, fingerprints the built dist files,
then imports actual exports HostedDecisionVerifier, JevVerifier,
HOSTED_DECISION_RUBRIC_FINGERPRINT, JEV_RUBRIC_FINGERPRINT and
ProviderCallBudget. No duplicate SDK/client. The reviewed local build and
runtime must be trusted; fingerprint is not a signature. The shared
Verifier.verify({claim,evidence}) and optional BatchVerifier.verifyMany
interfaces are the injection seam. HostedDecisionVerifier uses one request per
claim (verdict + evidence attribution together), disables HTTP redirects,
enforces payload size limits, and checks provider-specific response shapes.

Before a live run: explicitly confirm data egress to the selected provider, its
current retention policy (Liquid AI is marked ZDR; Gemini free tier and OpenAI
Decisions have distinct retention and billing rules), your right to send the
exact minimum English excerpts, account available pinned model, price estimate,
and actual account-side spend cap. Never send private media, personal identifiers,
target text, raw IDs, or unrelated context.

Supported live providers (`src/translation-fidelity/providers.mjs` — endpoints and
pricing table are frozen in code with source/date and cannot be overridden via env):

- `liquid` (default): `d1.3-ultra`, `POST https://api.liquid.ai/decisions/v1/systemone`,
  `$0.042 / 1M` (`$0.000042 / 1K`) estimated tokens, key `LIQUID_API_KEY_JEVGROUND`
- `gemini`: `gemini-decision-1`, `POST https://generativelanguage.googleapis.com/v1beta/decisions`,
  `$0.10 / 1M` (`$0.0001 / 1K`) paid list price in estimator even on free tier,
  key `GEMINI_API_KEY_JEVGROUND` (never reuse `GEMINI_API_KEY_SERMONFEED`)
- `openai`: `gpt-6-luna`, `POST https://api.openai.com/v1/decisions`,
  `$0.10 / 1M` (`$0.0001 / 1K`) estimated tokens, key `OPENAI_API_KEY_JEVGROUND`
- `jev`: TypeSafe `jev-*` models via `JevVerifier`, key `TYPESAFE_API_KEY`,
  requires `JEV_MODEL` and `JEV_USD_PER_1000_ESTIMATED_TOKENS`

Non-secret configuration: `DECISION_PROVIDER`, `DECISION_MODEL`,
`DECISION_MAX_ESTIMATED_USD`, `DECISION_MAX_ESTIMATED_TOKENS`, and
`JEV_GROUND_DIR`. Inject secrets at runtime via `bwa` only; never print, commit,
or put keys in `.env` or shell history. Smoke mode (`npm run fidelity:live-smoke`)
enforces hardcoded caps in code: `synthetic_non_gold` rights only, `20,000`
estimated tokens, `$0.01` estimated USD, and bounded requests (2 for hosted
decisions, 1 for Jev). Set `THEOVERIFY_LIVE_AUTHORIZATION` per run to
`recipient-retention-spend-reviewed` only after completing those checks.

    npm run fidelity:live-smoke -- --live --provider liquid --output reports/private/live-smoke.json

One actual provider attempt, two contrastive claims with identical evidence
batched via JevVerifier. Acceptance: original supported, flipped negation
contradicted, both cite e0, resolved model equals pin, valid probabilities and
rubric, exactly one reserved provider attempt. Result PASS only on those
criteria; wrong verdict FAIL; missing authorization/key/build, invalid result,
provider outage, etc. BLOCKED (nonzero exit). Capture sanitized result, elapsed
latency, attempt count, exact model/rubric/build/commit fingerprints. Actual
cost not reported, not estimated as actual. This is a capability smoke, NOT a
benchmark or accuracy estimate. No live run authorized/performed by this PR.

To replay a separately authorized live source/back pair in the comparison UI:

    npm run fidelity -- --verifier jev --live --max-attempts 2 --input request.json --output reports/private/live-report.json
    npm run fidelity:report -- --input reports/private/live-report.json --output reports/private/live-report.html

Use only a single segment with one candidate each direction for a two-attempt
cap. Larger groups may require additional attempts and will abstain when
budget is exhausted; do not raise the cap without separate authorization.
A real authorized Pashto/back-translation pair and qualified native review
are not included. No paid calls, actual provider outcomes, or human review
are claimed for this PR. The optional benchmark uses jev-ground's own runner
and JSONL format; no new benchmark framework or gold dataset is introduced.

## SermonFeed handoff (#19)

The existing Python TheoVerifyAdapter protocol in
src/sermonfeed/translation/evaluation.py expects Evaluation with source_fidelity
tuple of Finding, separate nullable confessional_comparison and abstention.
Bridge in the downstream adapter, not by creating another translation pipeline:
map local finding code/severity/rationale to Finding; use exact source/back
spans and semantic direction, verdict and evidence as separate details. For
contradicted semantic findings propose a reviewable source-fidelity finding
(e.g. SEMANTIC_CONTRADICTION); insufficient/unavailable/missing back translation
maps to explicit abstention, not disagreement or agreement. A supported
candidate is not approval. Adapter Identity should declare exact model,
dependency/rubric and all egress recipients; local path has none. Keep target
locale, segment ID, offsets and independent content hashes. Preserve native
and theology release blockers; do not convert BF&M differences into translation
defects. Integration in SermonFeed and actual native review are separate work.

## Verification

npm run check (Node 22, existing repository CI). Unit tests use injected fixtures
and fabricated contract shapes only; not a live provider test. Run the offline
demo and inspect fresh offline browser at narrow/wide sizes, RTL, malicious
script-looking text, missing input and injected faults. Confirm no requests in
developer tools, no browser storage, no false approval, and no network in CSP.
Run the live smoke separately only with explicit authorization; BLOCKED is not
PASS. Record actual CI results and head SHA in the PR. Do not auto-merge/deploy
or claim peer review.
