# Methodology charter (v0.1, 2026-10-13)

## Fundamental research question

Can we reproducibly evaluate an **explicitly expressed proposition** against independently reviewed, source-grounded doctrinal statements of **one** Christian confession?

This first phase does not ask which of 230 denominations is closest to a person. An answer aligning with the Baptist Faith and Message does **not** verify church membership, SBC cooperation or doctrinal truth.

## Six separate layers

1. **Authoritative source for the described tradition**: identify exact document, article/section, historical revision, official URL and availability.
2. **Doctrinal paraphrase**: an atomic, independently written interpretation of that source, independently reviewed with context and qualifications.
3. **User expression**: what a person actually affirms, denies, leaves uncertain or skips; free-text understanding is a separate, as-yet unimplemented inference task.
4. **Confessional relationship**: proposition-level aligned/conflicts/uncertain/not_assessed with provenance.
5. **Institutional affiliation**: membership in and cooperation of SBC churches is not inferable from an online doctrinal quiz.
6. **Normative theological assessment**: whether the proposition is *true* or *orthodox* under a stated confessional perspective is distinct from representing what a document says.

## Design constraints

- **Accuracy before reach**: validate a narrow Baptist corpus before additional traditions or comparisons.
- **Source revisions**: BF&M 2000 Article VI was amended June 14, 2023. Track the 2000 and amended contexts rather than generalizing backward.
- **No universal theological scalar**: doctrinal differences need not be comparable Euclidean distances.
- **Abstention is normal**: absent, ambiguous, contested or partial evidence is not negative or positive evidence.
- **No false precision**: do not publish arbitrary percentage alignment scores.
- **Preserve within-tradition plurality**: do not falsely impose one Calvinist/Arminian system when a confession leaves questions unsettled.
- **Independence**: original source corpus and validation method, without adopting third-party denomination scoring matrices.
- **Expert review**: at least two independent qualified source reviewers for a reviewed doctrinal claim; disagreements documented, not averaged away.

## What v0.1 proves, and does not prove

The CLI maps an explicit `affirm` to aligned, `deny` to conflicts, `unsure` to uncertain and `skip`/missing to not_assessed **relative to the exact draft question**. That demonstrates bookkeeping and isolation, not theological or AI classification accuracy. All seeded claims remain drafts.

## Grounding and evaluation plan

Use official historical confessional sources, versioned claims and reviewed question wording. Create gold-labeled synthetic/consented responses across affirmative, contradictory, partial, uncertain and adversarial examples. Compare Jev, Laya and conventional NLI using the independent `jev-ground` library. Evaluate per-class precision/recall, false-alignment, false-conflict, appropriate abstention, reviewer agreement, multilingual consistency, provenance, cost and latency. Keep the held-out set isolated from training and prompt development.

Sources: https://bfm.sbc.net/bfm2000/ and https://www.sbc.net/about/what-we-do/legal-documentation/constitution/
