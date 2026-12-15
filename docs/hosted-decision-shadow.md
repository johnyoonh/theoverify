# Hosted decision shadow comparison

This is an offline, provider-neutral research diagnostic for the existing fidelity request. It does **not** change the pinned Jev live bridge, the report schema used for release, or SermonFeed. No credentials, network calls, live authorization, person-level scores, or release approval are introduced.

Run the synthetic fixture locally:

```sh
mkdir -p reports/private
node src/translation-fidelity/shadow-cli.mjs --demo --output reports/private/shadow-demo.json
node --test test/shadow-comparison.test.mjs
```

The demo uses canned controls, not model results. For a real comparison, use `prepareShadowJobs(request)` from `shadow-comparison.mjs` in a trusted local operator's code to obtain the exact claim/evidence input and hash. Never publish those inputs. Compare only matching jobs: each run uses this shape:

```json
{
  "schema_version": "theoverify.shadow-run.v1",
  "id": "run-a",
  "mode": "imported_unverified",
  "provider": "liquid",
  "requested_model": "d1.2-ultra",
  "rubric_fingerprint": "<64 lowercase hex characters>",
  "request_hash": "<prepared request hash>",
  "rows": [{
    "segment_id": "<segment ID>",
    "claim_id": "<prepared claim ID>",
    "input_hash": "<prepared input hash>",
    "status": "available",
    "result": "<actual Verifier result object>"
  }]
}
```

Use an array of two to six such runs. In imported mode result.provider and result.rubricFingerprint must match the declared run, probabilities and confidence must validate, cache hits are rejected, and any echoed model must match the requested model. Missing model echo is not proof of model identity. Hashes align inputs; they do not authenticate the provider or prove an actual call. Missing rows and invalid results remain unavailable; insufficiency is a distinct verdict. The output excludes source/target text and provider error details, but contains private derived judgments, IDs and fingerprints. Keep it outside git and do not send to third parties without authorization.

```sh
node src/translation-fidelity/shadow-cli.mjs --request reports/private/request.json --runs reports/private/runs.json --output reports/private/shadow.json
```

The report compares bidirectional evidence judgments, not theological truth, person-level beliefs, model accuracy or translation quality certification. Disagreement triggers human investigation; agreement is not validation. Local abstentions remain excluded. All output is draft, with release blocked and no confessional comparison.

Before any actual hosted inference: review and merge johnyoonh/jev-ground#43 and #44; verify exact API versions, model availability, billing/credit eligibility, recipient-specific data rights/retention, per-provider budgets and no-real-data canaries; pin a reviewed upstream revision; use an independent rights-cleared and human-labeled benchmark; then review native-speaker and theology evidence. Do not alter the existing Jev live session or release gates merely to accept an imported result. Related #4, #39, #43, #45, #48 and #49; SermonFeed integration remains johnyoonh/sermonfeed#19.
