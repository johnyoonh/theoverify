# Public-figure teaching atlas

Open [index.html](index.html) directly in a modern browser. This standalone static pilot preserves the nine figures, 27 research cases and source metadata. It does not require an AI provider or modify the existing map server, its content-security policy, or the optional discussion assistant.

The interface applies the [Gemini DemoLab frontend design guidance](https://github.com/google-gemini/demolab/tree/main/skills/gemini-frontend-design): content-first directory, compact navigation, clear hierarchy, and restrained copy. The upstream skill and Apache 2.0 license are retained under `.agents/skills/gemini-frontend-design/`.

## Portraits
Eight portrait sources have listed open licenses; Tim Mackie's official portrait is linked pending permission. The default standalone page attempts each licensed thumbnail and original, then displays a link rather than a broken image. On an internet-connected computer, run from the repository root:

```sh
python3 scripts/cache-atlas-portraits.py
open web/atlas/TheoVerify-Atlas-offline.html
```

The explicit cache step embeds image bytes, checks MIME, signature and size, reports failures, and retains credits. The pull-request workflow attempts the same build and attaches the result to Actions without publishing it. Check the workflow log before relying on the offline portrait build. No real image download or browser navigation was available in the authoring environment.

The corpus is draft and unreviewed; symbols compare propositions, not entire people. Evidence and methodology remain accessible on demand. Do not treat this as a completed theological review or public release.
