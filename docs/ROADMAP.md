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

## Cross-repository verification integration (AnyJev / jev-ground / theoverify.org)

Live model inference stays separate from the public TheoVerify website:

1. **jev-ground — Tacit adapter** ([johnyoonh/jev-ground#33](https://github.com/johnyoonh/jev-ground/pull/33)): experimental localhost-only `AnyJevVerifier` over the stock Tacit HTTP gateway, with strict probability/evidence validation, bounded payloads, and offline unit tests (pending CI validation; no live-model accuracy claims).
2. **jev-ground — L0 bias correction** ([johnyoonh/jev-ground#34](https://github.com/johnyoonh/jev-ground/issues/34)): training-free AnyJev L0 local gateway, Apple Silicon support, and bias-ablation benchmarks.
3. **TheoVerify — shadow verification & calibration** ([johnyoonh/theoverify#39](https://github.com/johnyoonh/theoverify/issues/39)): offline/shadow verification of public-figure atlas evidence starting with N. T. Wright on exact, rights-cleared primary passages, gated by existing expert-review dependencies (#4, #10, #12, #17, #25).
4. **TheoVerify.org — reviewed evidence presentation** ([johnyoonh/theoverify.org#1](https://github.com/johnyoonh/theoverify.org/issues/1)): read-only import of reviewed, versioned verification artifacts into the public static atlas with no public live inference or person scores.
