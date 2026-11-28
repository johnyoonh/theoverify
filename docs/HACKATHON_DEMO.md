# TheoVerify: understand the teaching, examine the evidence

## Ministry task

A church leader preparing for a conversation needs to understand what selected sources say, which words carry different meanings, and where a comparison needs further interpretation. The map helps the leader prepare questions and inspect evidence without assigning scores to people.

## Two-minute walkthrough

1. Open the map with `npm run preview:map` and select **The Father's embodiment**. Observe that two explicit source descriptions can still require interpretation before their relationship is classified.
2. Select each proposition to inspect the official source, exact locator, edition, and scope note. The source link permits independent reading; the displayed wording is an original draft paraphrase.
3. Select **What does divine unity mean?**. Explain why similar language can conceal different formulations. The comparison remains a research draft.
4. Select **Christ's bodily existence**. Show the limited overlap and its stated limits. A narrow common-ground proposition does not become a whole-tradition alignment score.
5. Export a discussion brief containing the chosen question, source-linked propositions, interpretive caveats, and discussion prompts.
6. If a server API key is configured, ask a question about the selected case. Show the answer's citations and draft label. Explain that the assistant uses curated summaries and does not fetch or verify the full primary texts.

Do not narrate a prerecorded or synthetic model answer as a live result. If no key is configured, demonstrate the working map and identify the AI integration as implemented but untested against a live provider in this environment.

## What is implemented

- Three interactive cases, six draft propositions, three official source references.
- Case search, direct case links, source inspection, and a local Markdown discussion brief.
- A dependency-free local Node server and a self-contained HTML build.
- Optional server-side OpenAI research assistance with a bounded case context, input limits, a timeout, and case-specific citation validation.
- Automated checks for source references, draft status, excerpt-scope errors, and server/provider boundaries.

## What is outside this prototype

Qualified theological review is pending. Source passages are not imported, semantically verified, or automatically refreshed. Public-figure belief profiles, sermon judgments, and doctrinal accuracy scores are not provided. The model's text remains capable of error even when its citation identifiers are valid.

## Development disclosure

The pre-existing project base is commit `7672f1b1e0b02ce57f628cc1e38c5111083221ed` (October 15, 2026). That base included the deterministic BF&M framework, source catalog, evaluation schema, and local transcript preview. The map, curated comparison cases, discussion-brief export, portable build, and optional case-based AI research assistant are new work on the feature branch. GitHub commit timestamps identify when that new work was saved.

This document is a demo guide, not a submission or a claim of hackathon eligibility. Check the organizer's current rules and deadline independently before submitting.

## Review before public release

The repository's existing `AGENTS.md` prohibits automatic merging or deployment. Follow `docs/REVIEW_PROTOCOL.md` for two independent qualified human source checks before promoting theological content from draft. The source notes distinguish the historical text attributed to Joseph Smith from the contemporary institutional Godhead summary.
