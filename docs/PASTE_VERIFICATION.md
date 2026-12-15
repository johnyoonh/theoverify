# Paste verification research prototype (#25, #26)

This is a local, explicit-selection workflow separate from the existing intake preview and translation-fidelity workflow. It does not determine beliefs, membership, orthodoxy, theological truth or person-level scores. Candidate segmentation is heuristic; it is not speaker authentication or atomic doctrinal parsing. Every finding remains draft_unreviewed. The checked-in canonical BF&M registry is metadata-only and all its paraphrases are drafts, so the default report **cannot** establish categorical alignment.

## Run locally

Node 22+. First inspect segment IDs with `npm run intake -- fixtures/intake-synthetic.txt sermon`. Create a local request JSON (never commit real pasted material):

```json
{
  "text": "Participant: I affirm that Scripture is divinely inspired by God.",
  "sourceType": "conversation",
  "selections": [{"segment_id":"segment-0001","claim_id":"BFM-I-01","revision":"2000"}]
}
```

The text is synthetic, non-gold. Use `npm run paste:verify -- request.json` or stdin (`-`). Without explicit selections, every candidate is not_assessed. A selection can include an operator-supplied `proposition` for the attribution check; it is not a human review. Revision is mandatory (Article VI uses 2023-06-14). The default exact-match mock is deliberately non-semantic, does not call remote services and is not an accuracy evaluation. Nonassertions, mixed/ambiguous context, quotes, AI roles and questions abstain. Provider errors, malformed or unattributed responses and oversize evidence are explicit unavailable states, not semantic insufficiency or confessional silence. Requests are bounded to 20 selected candidates and 6,000 UTF-16 units per evidence excerpt; no truncation. The live path uses the shared pinned Jev factory, request budget, model/rubric/build fingerprints and result normalization; no automatic retry, and a failed provider call opens a circuit for the rest of the report. No persistent cache or trace is configured.

For a portable report explicitly confirm export:
```sh
npm run --silent paste:verify -- --html --confirm-export request.json > private-report.html
```
Open the file locally. The export contains sensitive paste excerpts; keep it private, delete the saved file when no longer needed, and don't upload it without consent. The viewer uses textContent, a hash-pinned script and no-network CSP. It separates paste and confession spans, displays missing passages and review status, allows local correction notes (not reviews), and prepares a copyable summary only after confirmation. The clear button removes the in-memory preview, not the saved file. No text is silently persisted by the application; stdout is deliberate report output and shell redirection/history are under operator control.

## Source evidence, scope, and review

No full-text acquisition or redistribution is authorized by this PR. The optional `--source-bundle LOCAL.json` is an operator-supplied in-memory bundle, only after separate edition, checksum, file-level license, contamination and independent human review. Do not commit it. It is **not** supplied by the paste author or model. The existing source registry must also record two qualified human signoffs on the selected paraphrase. All current entries remain draft.

The bundle contract:
- edition_id, source_id, url, registry_fingerprint (SHA-256 of JSON.stringify(registry)), document, document_sha256 (SHA-256 UTF-8), license.
- approval: edition_verified, file_license_reviewed, contamination_reviewed, local_analysis_cleared (all true); display_cleared and remote_cleared are separate explicit permissions; signoffs (two distinct qualified human reviewer_id, perspective, reviewed_on ISO date, source_checked true).
- passages: claim_id, revision, locator (exact registry values), passage_id, start/end (UTF-16 half-open in the approved document), sha256 of the exact span. Offset and checksum validation precede provider execution. Metadata is never substituted for text.
- scope: claim_id, candidate_sha256 (exact normalized candidate), edition_id, registry_fingerprint, document_sha256, revision, boundary_passage_id, decision (addressed / qualified / not_specified / undecidable), status reviewed, complete_edition_review true, covered_articles (all I–XVIII), rationale and two distinct signoffs. A structural check cannot authenticate reviewers or a license; a real editorial process is required. A boundary passage is not proof of absence. Without the complete reviewed scope record or usable passage, the gate returns undecidable, never not_specified.

Stages: conservative candidate gate → provider attribution against the original labeled line → independent source fidelity against the exact licensed canonical span → independent scope gate → conditional comparison only for supported attribution/fidelity and addressed scope. Source review, scope review and paste finding review stay distinct. Only a valid live comparison with those prerequisites can yield provisional aligned/conflicts; even then no reviewed finding is implied. A mock cannot validate agreement. Missing sources, mismatched versions, unavailable providers and incomplete review remain uncertain or not_assessed. No provider can mutate registry files or history.

## Optional live execution

Only after the data owner explicitly clears transmission and reviews the TypeSafe/Jev recipient, retention, spend and privacy disclosure, and the canonical passage is remote-cleared. Follow docs/TRANSLATION_FIDELITY.md for the pinned clean local jev-ground checkout/build, exact JEV_MODEL, TYPESAFE_API_KEY, THEOVERIFY_LIVE_AUTHORIZATION=recipient-retention-spend-reviewed and explicit estimated-token/cost budgets. Set an account-side spend limit. Example (synthetic input only until rights clearance):

```sh
npm run paste:verify -- --live --accept-privacy --rights synthetic_non_gold --max-requests 4 request.json
```

This sends selected original line excerpts, candidate/speaker label and remote-cleared source spans to Jev; a key alone never opts in. No API keys in requests or reports. The shared checkpoint fingerprint identifies the local dependency build, not undisclosed remote model weights. No live benchmark or human peer review is claimed. The synthetic tests exercise structural behavior only.

Run `npm ci && npm run check` and optionally `node --test test/paste-verification.test.mjs`. The existing translation fidelity and intake paths are not changed.
