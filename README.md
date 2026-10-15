# TheoVerify

**Source-first theological research and confessional alignment.**

Version 0.1 is an independent, research-only prototype based on the **Baptist Faith and Message 2000**, including the **June 14, 2023 amendment to Article VI**. It intentionally starts with one confession, not hundreds of denominational categories.

**Status: pre-alpha and not scholarly reviewed.** The initial 14 propositions (nine of 18 BF&M articles) are short original paraphrases marked draft. A deterministic CLI evaluates only explicit `affirm`, `deny`, `unsure`, or `skip` answers. Nothing in this release determines Southern Baptist membership, the truth of a tradition, orthodoxy, spiritual maturity, or a denomination-match percentage. It does not call AI models.

## Run

Node.js 22+; no runtime dependencies.

    npm ci
    npm run check
    npm run claims
    npm run assess -- fixtures/example-answers.json

Assessment output retains source version, article locator, draft/review state and four possible per-claim outcomes: aligned, conflicts, uncertain, not_assessed. Empty or missing answers never become agreement.

## Sources

- [Official Baptist Faith and Message 2000](https://bfm.sbc.net/bfm2000/) — canonical document, with Article VI amended June 14, 2023.
- [SBC Constitution](https://www.sbc.net/about/what-we-do/legal-documentation/constitution/) — contextual reference for **cooperating churches**, not a test of individual membership.

## Architecture

- data/bfm2000/claims.json — versioned doctrinal propositions with source location, amendment, review state.
- src/ — deterministic registry validation and explicit-answer assessment.
- test/ — local, dependency-free regression tests.
- docs/METHODOLOGY.md — epistemic boundaries and criteria.
- docs/REVIEW_PROTOCOL.md — independent human source review and adjudication.
- docs/ROADMAP.md — staged research and Jev/Laya evaluation roadmap.
- AGENTS.md — coding and research safety requirements.

## Independent development

The initial ontology and datasets are produced independently from TheoCompass and other theological quizzes; their scoring matrices, question banks and proprietary theological classifications are not incorporated. `jev-ground` is a possible future provider-independent evidence-verification integration—not an authoritative source of doctrine.

Private project, no open-source license selected. This scaffold does not grant third-party redistribution rights.

## Source provenance and acquisition

See [Source Policy](docs/SOURCE_POLICY.md). The metadata-only [source manifest](data/sources/manifest.json) catalogues 15 official or prospective sources with licensing and edition warnings. All 14 BF&M draft propositions now cite the exact canonical source ID. No third-party texts or benchmark rows are imported by this initialization.

## Evaluation schema (non-gold)

The [four-task evaluation protocol](docs/EVALUATION_PROTOCOL.md) specifies source fidelity, source scope, user stance and confessional alignment as separate label spaces. `fixtures/evaluation-schema-only.json` is explicitly **synthetic, unreviewed, and not a benchmark**. Validation prevents paraphrase-family leakage, unseen-topic contamination and unreviewed `not_specified` claims. Run `npm run check:evaluations` to inspect its structure.


## Local sermon/conversation paste preview (unreviewed)

An offline, browser-only **structure preview** is available without any backend or AI model:

    npm run preview:intake

Then visit http://127.0.0.1:4173. Paste up to 60,000 UTF-16 code units; the preview marks supplied speaker labels, questions, quotations, hypothetical statements and unreviewed candidate beliefs, with raw-text offsets. Clear removes the text from the page. No logging, remote API calls, persistent browser storage, doctrinal verdicts or abuse/cult judgments are implemented. This is a prototype, **not** a production privacy/security certification and **not** theological verification.

A JSON preview from a **synthetic** example is also available:

    npm run intake -- fixtures/intake-synthetic.txt conversation

The source parser intentionally does not authenticate speaker labels, disambiguate every quotation, split complex theology into atomic claims, or derive users' religious identity. Quoted claims and AI-generated replies must not be interpreted as the uploader's beliefs. Input analysis is deliberately local; review privacy and licensing before handling actual third-party transcripts or exposing a remote service.

For the evidence-verified version, see #25. For defensible Nicene/Protestant and safeguarding cautions, see #32–#35 and [Deep research requests](docs/DEEP_RESEARCH_REQUESTS.md). Neither automated theology nor safeguarding conclusions are ready for deployment.
