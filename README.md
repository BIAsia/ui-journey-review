# UI Journey Review

**Ask your coding agent to show what it built as a user flow.**

Screenshots, actions, decisions, errors, and retries—connected on one canvas. A familiar design-review format for reviewing AI-built interfaces.

This repository contains an English agent skill and a portable static viewer. The skill guides the agent through tracing the actual flow, collecting evidence, and presenting the result for human review.

![Viewer walkthrough using real captures of the bundled viewer](docs/preview.png)

## Install

With the Skills CLI (Node.js 22.20+):

```sh
npx skills add BIAsia/ui-journey-review --skill ui-journey-review
```

Or clone this repository and copy `skills/ui-journey-review` into your agent's skill directory. Keep its `scripts`, `references`, `assets`, and `agents` folders together. The workflow requires file/shell access and a browser or simulator capture tool; it does not depend on a particular browser automation provider.

## Use

```text
Use $ui-journey-review to show the feature you just built as a user flow.
Include the entry point, real screenshots, branches, errors, and retries.
Keep the review read-only and identify anything you could not verify.
```

Other useful requests:

- “Map onboarding for new and returning users. Show where the paths differ.”
- “Show the before and after for this change, including failure and recovery.”
- “Make this feature easier to review: what does the user see, do, and reach next?”

The result is a local static site plus one evidence index with capture provenance and verification limits. Publishing that output is a separate action.

## Try the viewer

Requires **Python 3.10+** and a modern browser. No package installation, application backend, remote font request, or API key is needed; Mona Sans (SIL OFL-1.1) is bundled directly inside the static export.

From the repository root:

```sh
python3 skills/ui-journey-review/scripts/build.py \
  skills/ui-journey-review/assets/examples/viewer-walkthrough/journey.json \
  --output dist/viewer-walkthrough
python3 -m http.server 43192 --bind localhost --directory dist/viewer-walkthrough
```

Open [localhost:43192](http://localhost:43192). Choose a different free port if necessary.

The walkthrough uses real browser captures of the viewer itself. It demonstrates screenshot enlargement, theme pairs, and an optional branch without including private product data. A second example, `assets/examples/flow-outline/journey.json`, is an explicitly illustrative diagram with no product screenshots.

The project's [intro site](site/README.md) is a live 44-screen (88 Light/Dark capture) cross-platform review built the same way from real native iOS (`Offloop.app` on iPhone 17 Pro, iOS 27.0) and in-product macOS Electron Local Agent flows — with 7 collapsible branches, error states, confirmation modals, and dual themes on one canvas. Build it with `python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site`.

### Run the checks

Use Python for the exporter and Node.js 22+ with Chrome or Chromium for the viewer (set `CHROME_PATH` if Chrome is not found). Neither needs package installation:

```sh
(cd skills/ui-journey-review/scripts && python3 -m unittest test_build.py)
node --test skills/ui-journey-review/scripts/test_journey.mjs
```

The viewer suite drives real input in headless Chrome: panning from screenshots, returning from a detail by every path, pinch zoom, deep links, and history edge cases.

## What's included

- A focused [SKILL.md](skills/ui-journey-review/SKILL.md) for evidence-based user-flow reviews.
- A pan-and-zoom canvas with zoom and fit controls, light/dark mode, screenshot dialogs that browser Back can close, deep links, optional branches, and note nodes for explanations and copyable commands.
- A standard-library Python exporter that validates graph references, local asset paths, theme pairs, checksums, and required provenance.
- [Capture guidance](skills/ui-journey-review/references/capture-and-review.md) and a [data-format guide](skills/ui-journey-review/references/journey-format.md), which also documents how the viewer owns its state.

The renderer is adapted from an existing product-review workflow. Product-specific paths, accounts, screenshots, and release procedures are excluded.

## What counts as evidence

Use real product captures or clearly labeled fixtures rendering real components. A diagram, mocked screenshot, valid JSON file, or passing export does not prove a product flow works. Still images do not prove timing or motion. The agent must open and inspect the result and identify missing coverage.

The bundled format currently requires light/dark pairs for screen nodes. For a single-theme product or missing captures, record the gap instead of manufacturing a second theme. A schematic flow is useful for planning but is not screenshot verification.

Only build trusted local journey files into a dedicated directory. Before sharing an export, inspect its complete contents and all image pixels for private data. Old output files are not automatically removed; use a fresh export directory for publication.

## License

[MIT](LICENSE).
