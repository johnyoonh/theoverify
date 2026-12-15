# TheoVerify

**Source-first theological research and confessional alignment.**

**Live theological atlas:** [TheoVerify.org](https://theoverify.org/) · [Guided research pilot](https://theoverify.org/#research) · [Interactive doctrine map](https://theoverify.org/#map).

This repository contains the underlying research prototype and local reproducibility workflows. The live atlas is the public-facing research preview; its draft evidence and comparisons are not independently validated theological judgments.

Version 0.1 is an independent, research-only prototype based on the **Baptist Faith and Message 2000**, including the **June 14, 2023 amendment to Article VI**. It intentionally starts with one confession, not hundreds of denominational categories.

**Status: pre-alpha and not scholarly reviewed.** The initial 14 propositions (nine of 18 BF&M articles) are short original paraphrases marked draft. A deterministic CLI evaluates only explicit `affirm`, `deny`, `unsure`, or `skip` answers. Nothing in this release determines Southern Baptist membership, the truth of a tradition, orthodoxy, spiritual maturity, or a denomination-match percentage. The explicit-answer CLI and transcript preview do not call AI models. The separate map research assistant described below is optional and uses only the selected curated research case.

## Technical deep dive: evidence-grounded translation fidelity

TheoVerify keeps **source fidelity, confessional alignment, user stance, and source scope separate**. This section describes the translation-fidelity implementation, not the public atlas's theological conclusions or an independently reviewed translation benchmark.

```mermaid
flowchart LR
    A["Versioned request + exact UTF-8 hashes"] --> B{"Validate schema, locale and rights"}
    B -->|Invalid| X["Reject or abstain"]
    B -->|Valid| C["Source / target / independent back-translation"]
    C --> D["Local structural diagnostics"]
    C --> E["Candidate claims and evidence jobs"]
    E --> F["Source to back: possible omissions"]
    E --> G["Back to source: possible additions"]
    F --> H{"Explicit verification mode"}
    G --> H
    H --> I["Offline fixture or local diagnostic"]
    H --> J["Authorized pinned live verifier"]
    H --> K["Unavailable / abstained"]
    I --> R["Validated report"]
    J --> R
    K --> R
    D --> R
    R --> U["Separate human-review overlay"]
```

The input includes an independently obtained back-translation; TheoVerify itself does not generate a Pashto translation. Candidate frames are supplied verbatim or use whole segments; neither is assumed to be gold atomic proposition extraction.

### Request / result contract

| Layer | Invariant | Inspect |
|---|---|---|
| Input | Opaque asset/segment IDs, locale, timing, source/target/back text and exact SHA-256 fingerprints | [request schema](schemas/translation-fidelity-request.v1.json), [contract](src/translation-fidelity/contract.mjs) |
| Evidence jobs | Both directions; claim and evidence text with exact spans | [contract](src/translation-fidelity/contract.mjs) |
| Local checks | Surface negation, actor/attribution and missing-back risks; no finding is not proof | [local diagnostics](src/translation-fidelity/local.mjs) |
| Semantic result | `supported`, `contradicted`, `insufficient`; positive/negative verdict requires linked evidence | [verification](src/translation-fidelity/verify.mjs) |
| Execution | Fixture/live/unavailable/abstained distinguished; no silent fallback | [live gate](src/translation-fidelity/live.mjs), [provider specification](src/translation-fidelity/providers.mjs) |
| Report | Validate schema, spans, fingerprints, execution provenance; preserve review state | [report schema](schemas/translation-fidelity-report.v1.json), [report renderer](src/translation-fidelity/report.mjs) |
| Human review | Separate attestations; provider output cannot promote release status | [human review](src/translation-fidelity/human-review.mjs), [runbook](docs/TRANSLATION_FIDELITY.md) |

### Failure semantics and an illustrative control

| Source proposition (synthetic) | Candidate back-translation | What to inspect |
|---|---|---|
| The message is **not** limited to one nation. | The message is not limited to one nation. | Faithful control; matching wording alone is not semantic certification |
| The message is **not** limited to one nation. | The message is limited to one nation. | Deliberate negation inversion |
| A source proposition is present. | Back-translation missing. | No semantic jobs from missing evidence; abstain rather than infer agreement |
| Any claim | Provider transport fails | Execution unavailable, not semantic insufficiency or a passing verdict |

The examples are explanatory, not reported live results. The offline demo is a non-gold contrastive fixture, with placeholder RTL text. Never measure accuracy from canned fixture verdicts.

```mermaid
sequenceDiagram
    participant C as Caller
    participant T as TheoVerify
    participant P as Explicit verifier
    participant R as Reviewer
    C->>T: Versioned request and hashes
    T->>T: Validate and build bidirectional evidence jobs
    alt Authorized live mode
        T->>P: Claim and exact evidence only
        P-->>T: Verdict and attributed evidence IDs
        T->>T: Validate returned model, rubric and evidence
    else Offline or unavailable
        T->>T: Record diagnostics, fixture or abstention
    end
    T-->>C: Draft report and provenance
    R->>R: Independently inspect source and target
    R-->>C: Separate review record
```

## Reproduce the offline walkthrough

Node 22+. No provider calls, credentials or network required for this workflow.

```sh
npm ci
npm run check
mkdir -p reports/private
npm run fidelity:demo -- reports/private/fidelity-demo
```

Open the generated `report.html` locally. Use a new output directory; reports contain raw input text and must remain private. The local renderer checks consistency and provenance, not authenticity or human agreement. See [translation fidelity runbook](docs/TRANSLATION_FIDELITY.md), [offline regression cases](test/translation-fidelity.test.mjs), and [paste evidence verification](docs/PASTE_VERIFICATION.md).

For a deeper engineering discussion, start with `jobsFor` in the contract and `normalizeResult` in the verifier, then inspect [provider-neutral shadow comparison](src/translation-fidelity/shadow-comparison.mjs). The live Jev path is implemented, but requires explicit authorization, pinned build, spend limits and approved recipients; no live evaluation result is implied. A representative benchmark must use independent labels, held-out paraphrase families and report false acceptance, false rejection, abstention, latency and actual costs. This is separate from the atlas and confessional alignment workflows.



## Theological evidence map

Explore a question, compare two source-linked propositions, inspect the interpretive limits, and export a discussion brief:

    npm ci
    npm run preview:map

Open **http://127.0.0.1:4174**. No credentials or runtime dependencies are needed for the map.

The first collection has three bounded comparisons: the Father's embodiment, divine unity, and Christ's bodily existence. Every proposition and comparison is **draft_unreviewed**. Selecting a source opens its official page; the demo stores original short paraphrases and metadata, not source texts. The existing BF&M assessment and local-only transcript preview remain separate workflows.

For a portable, self-contained HTML demo:

    npm run build:map

Open `dist/index.html` in a browser. Case selection, source inspection, search, and discussion-brief exports work locally. This portable edition does not call an AI service.

### Optional AI research assistant

The server can answer questions about the selected case using an OpenAI API key supplied through the server environment. Set `OPENAI_API_KEY` and optionally `OPENAI_MODEL`, then run `npm run preview:map`. Alternatively, create an ignored `.env` file and run `node --env-file=.env scripts/serve-map.mjs`. Never put an API key in browser JavaScript or commit it.

The UI discloses when questions will be sent to OpenAI. AI answers use the selected case's **draft paraphrases and metadata**, not a fresh reading or verification of the full primary texts. Returned citation identifiers are checked against that case. This establishes reference integrity, not theological accuracy or semantic entailment. Every answer remains an unreviewed research draft. Without a key, the assistant is visibly unavailable while the map continues to work. The existing transcript preview never routes pasted material to this assistant.

See [demo walkthrough](docs/HACKATHON_DEMO.md), [source notes](docs/MAP_SOURCES.md), and [human review protocol](docs/REVIEW_PROTOCOL.md).

## Run

Node.js 22+; no runtime dependencies.

    npm ci
    npm run check
    npm run claims
    npm run assess -- fixtures/example-answers.json

Assessment output retains source version, article locator, draft/review state and four possible per-claim outcomes: aligned, conflicts, uncertain, not_assessed. Empty or missing answers never become agreement.

## Paste evidence verification (local research draft)

Inspect candidate segments with `npm run intake`, then explicitly select a versioned confession claim in a local request and run `npm run paste:verify -- request.json`. The default is an offline non-gold mock; an explicitly confirmed portable report displays both paste and confession citations. Missing licensed passages or human-reviewed source/scope records remain uncertain or not assessed. Optional live Jev is separately authorized and budgeted. See [paste verification workflow](docs/PASTE_VERIFICATION.md). The intake preview remains local-only and unchanged.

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

The initial ontology and datasets are produced independently from TheoCompass and other theological quizzes; their scoring matrices, question banks and proprietary theological classifications are not incorporated. The translation-fidelity bridge includes an explicitly authorized, pinned `jev-ground` integration—not an authoritative source of doctrine. See the fidelity runbook above.

This repository is publicly viewable; no open-source license has been selected. Public visibility does not itself grant additional reuse or redistribution rights.

Research release policy: prioritize reproducible methods, documented schemas, and rights-cleared, reviewed evidence for public release. Unpublished research, held-out evaluation data, sensitive materials, and unlicensed source texts should not be published without a separate review. Existing source-specific rights remain applicable.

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

## Translation fidelity bridge (#48–#49)

Run `npm run fidelity:demo -- reports/private/fidelity-demo` (create the parent directory first) to generate a private, portable offline comparison from explicitly non-gold contrastive controls. No provider calls are made. See [the contract and live Jev runbook](docs/TRANSLATION_FIDELITY.md) for the pinned `jev-ground` integration, explicit live authorization, adversarial smoke acceptance criteria, privacy limitations, and SermonFeed handoff. Existing atlas/intake paths are unchanged.
