# Source provenance and rights policy

The catalog in [../data/sources/manifest.json](../data/sources/manifest.json) is **metadata-only**. It does not authorize full-text copying, redistribution, scraping, fine-tuning or publication of third-party materials.

## Source priority

1. Official Southern Baptist Convention Baptist Faith and Message 2000, with the **June 14, 2023 amendment to Article VI**: sole normative reference for the initial claim registry.
2. Official SBC comparison chart (1925, 1963, 2000): contextual historical source only. Do not attribute current 2023 Article VI wording to earlier editions.
3. SBC Constitution: convention cooperation and institutional rules, never individual belief or membership certification.
4. Historical Abstract of Principles, Creeds.json, and additional confessions: separate editions and source-specific rights required before comparative work.

All 14 claims are **draft_unreviewed** original paraphrases. Each cites `sbc-bfm-2000-2023` and the appropriate article revision. A canonical citation is not proof of expert theological verification.

## External datasets

- **ContractNLI:** dataset CC BY 4.0, not Apache 2.0. Its hypotheses were used to train some evidence models; reported scores must disclose contamination.
- **SciFact:** inspect the distinct rights of claims, evidence annotations and research abstracts.
- **VitaminC:** repository code metadata says MIT; check revision datasets/Wikipedia-derived content independently.
- **FMG-Bench:** repository LICENSE states Apache 2.0 for specified code paths, CC BY 4.0 for benchmark data and content.
- **CTTAF:** pinned published CSV currently contains 732 questions; do not assume an unverified 900-question release.
- **CADRE:** code Apache 2.0, yet README notes benchmark data rights are unsettled.
- **Creeds.json:** author notes several modern works excluded from Unlicense; examine each text and translation.
- **Open Christian Data:** dataset-level CC0 notice does not automatically resolve embedded source rights.
- **USFM reference parser:** MIT tool code does not grant rights to Bible translation text.

## Mandatory approval before import

Record exact download URLs, per-file content vs code license, relevant editions/translations, immutable upstream revision and acquired file SHA-256, rights for redistribution/training, required attribution, and training/test overlap. Only then change an individual source's acquisition policy in a separately reviewed implementation; current validation intentionally rejects anything other than `metadata_only`.

Every GitHub entry pins the **repository revision** that was inspected. It is **not** a checksum for a downloaded benchmark artifact. CI must remain offline and must not download these sources.

## Local checks

    npm run check:data
    npm test
