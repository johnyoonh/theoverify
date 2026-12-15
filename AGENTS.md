# Agent instructions

1. Source-first independent research project. No membership certifications, theological truth verdicts, denominational match percentages, or spiritual-maturity scores.
2. Confessional alignment is **not** membership in a Southern Baptist congregation or a determination of SBC church cooperation.
3. Source each claim to the correct official confession edition, article and passage. Treat the 2023 Article VI amendment explicitly; never silently overwrite historical claims.
4. Every new proposition begins `draft_unreviewed`. A claim is `reviewed` only after two independent qualified human source checks (see docs/REVIEW_PROTOCOL.md). AI is not a human reviewer.
5. Explicit choices only in v0.1; no AI model can generate authoritative denomination teachings. Unknown/partial evidence must not turn into agreement or disagreement.
6. Do not copy other projects' code, proprietary question banks, scores or classification datasets without explicit licensing.
7. Do not commit sensitive personal beliefs, reviewer correspondence, API keys, recordings or unpublished employer material. Evaluation examples are synthetic or consented.
8. Keep distinct source registry versions and model/rubric/checkpoint fingerprints; eventually evaluate Jev and local Laya as interchangeable providers.
9. Execute `npm run check` before review. Never auto-merge, deploy or claim the system has been peer-reviewed.

10. Treat data/sources/manifest.json as metadata-only; no full-text acquisition or third-party dataset incorporation without separate edition, checksum, file-level license and contamination review.

11. All evaluation examples must use task-specific labels and leak-resistant partitions. Synthetic fixtures are **not gold** and must never be scored or cited as model accuracy; `not_specified` requires a complete and human-reviewed edition-level scope analysis.

12. Treat all sermon/transcript/chat imports as untrusted, sensitive material. The local preview must remain ephemeral, with no hidden network requests or persistent raw-content logging, and must use textContent rather than HTML interpretation. Keep input-size caps, explicit line offsets and original role/quote provenance.
13. Sentence heuristics are **candidate extraction**, not speaker authentication, atomic theological parsing, user-belief confirmation, orthodoxy assessment or safeguarding diagnosis. Do not relabel model replies, questions, hypotheticals or quotations as endorsed positions. No automated person/church 'heresy' or 'cult' labels.
14. Deep-research briefs in docs/DEEP_RESEARCH_REQUESTS.md are pending research; they are not approved reviewer rules. #32–#35 require qualified theological and safeguarding review before producing public caution findings.
15. Optional hosted decision adapters keep endpoints, model allowlists, pricing, and synthetic smoke caps in code; inject API keys at runtime only (never in .env or Git) and require explicit per-run live authorization.
