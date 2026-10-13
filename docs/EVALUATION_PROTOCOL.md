# TheoVerify evaluation protocol (engineering draft)

**No reviewed theological gold examples exist in the repository.** The synthetic fixture demonstrates schema and split validation only; do not use fixture outcomes to claim theological or model accuracy.

## Four different questions, four different label spaces

| Task | Inputs | Labels |
| --- | --- | --- |
| source_fidelity | proposed doctrinal paraphrase + exact source passage | supported / contradicted / insufficient |
| source_scope | theological position + **complete** edition of the confession | addressed / qualified / not_specified / undecidable |
| user_stance | user's expression + doctrinal question | affirms / denies / unclear / unanswered |
| confessional_alignment | reviewed doctrinal claim + reviewed stance + scope constraints | aligned / conflicts / uncertain / not_assessed |

Do not silently map three-way NLI labels onto ecclesiastical membership judgments. Document/source fidelity is not a theological truth decision; expressed user belief is not the same as demonstrated understanding.

## Evidence and unmentioned claims

- Verified support/conflict must identify source-linked passage spans, not merely a plausible label.
- A passage locator records where evidence may be inspected; for released gold, add quote-level or line/offset-level evidence fingerprints after legal and editorial review.
- Absence of retrieved passages is not proof that the confession does not address an issue.
- A gold `not_specified` decision requires a documented complete edition, human-reviewed full-edition scope assessment and nearest relevant boundary locator. Without those, emit `undecidable`.
- Do not present historical confessions as interchangeable. Current Article VI was amended in 2023.

## Split and contamination rules

- Each paraphrase family belongs to exactly one of development, validation, locked_test and unseen_topic.
- Every topic represented in unseen_topic is completely absent from the other three splits.
- Keep derived translations and paraphrases in the same family/cohort as their source; if one family has both English and Korean examples, it must not straddle partitions.
- Group editions of otherwise identical claims carefully; source-swapped *contrastive pairs* must not leak across splits.
- Use development for prompt and model iteration, validation for calibration and threshold selection, locked_test for final reporting and unseen_topic for held-out doctrine generalization.
- Audit whether upstream models already trained on ContractNLI, SciFact, or other external tasks. Never report a familiar dataset as a clean external blind test.
- Add a proposition-only (no source) and majority-class baseline in issue #14 to catch memorized label priors.

## Reviewer and privacy requirements

- Every gold example must trace to a reviewed canonical doctrinal assertion and independently adjudicated example, with two distinct qualified human reviewers; synthetic or AI-generated outputs do not count.
- Store stable opaque reviewer IDs and dated adjudication rationale. Authentication of human reviewers and actual records is separate work (issue #17).
- Do not ingest actual personal religious beliefs without documented consent, privacy protection, and retention policy. The current fixture uses invented, non-personal statements.
- Source text rights are recorded in the metadata-only source manifest and must be cleared before download/redistribution.

## Future quantitative reporting

Record per-task macro-F1, per-class precision/recall, error denominators, false alignment/conflict, coverage-conditional abstention, evidence recall/precision, source-attribution quality, English/Korean calibration, proposition-only lift, and contrastive revision flip accuracy. Only compute these on independently labeled gold with a disclosed split and pin the model, source, rubric, data version and checkpoint.

Do not combine mutually incompatible labels or assign denomination percentages by averaging document entailment scores.

## How to validate the engineering fixture

    npm run check:evaluations
    npm run check

See the issue sequence #9, #10, #11, #12, #13, #14, #16, and existing #1, #2, #3, #4. This file is a development methodology, not an independently peer-reviewed paper.
