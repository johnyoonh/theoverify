# Research roadmap

## P0: One authoritative Baptist confession
- Review 14 draft propositions from nine BF&M articles, correcting ambiguity before expanding to all 18.
- Handle the 2023 Article VI revision explicitly.
- Obtain independent human theological review and record unresolved disputes.
- Create human-labeled synthetic or consented, rights-cleared affirmative/negative/uncertain/partial answers.
- Prove source consistency, abstention and isolation through offline CI.

## P1: Reproducible verification
- Define a rubric for free-text answer-to-claim alignment distinct from confession truth.
- Compare Jev, locally hosted Laya and conventional NLI via jev-ground.
- Pin model, checkpoint, prompt, source version and data split; isolate provider caches.
- Report precision/recall, false alignment and conflict, abstention, reviewer agreement, calibration, cost, Korean/English and adversarial behavior.

## P2: Historical context and theological mapping
- Attach meanings, terminology history and interrelated doctrinal concepts to authoritative sources.
- Compare another *independently verified* confession with its own review/CI.
- Add explicitly reviewed cross-tradition links; edits in one tradition cannot silently relabel another.
- Introduce educational visualization only after validation. No hidden normative scores.

## Current implemented research infrastructure
- Issue #9: metadata-only, edition-aware source/provenance manifest (in PR until CI).
- Issue #11: four-task schema, unreviewed synthetic examples, held-out-topic/paraphrase split validation and refusal to score unlabeled pseudo-gold (in PR until CI).
- Issue #10 remains open: authoritative full-document source inventory, exact text span indexing and reviewer-validated scope judgments are *not* available yet.
- Human-reviewed doctrinal claim provenance and real gold labels under #1, #2, #3, #12 remain open.
