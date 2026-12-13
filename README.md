# UI Journey Review

**Show what you or your coding agent built as an interactive user flow.**

Screenshots, actions, decisions, errors, and collapsible branches—connected on one GPU-accelerated pan-and-zoom canvas. Zero runtime dependencies, self-hosted Mona Sans (SIL OFL-1.1), pure achromatic Light/Dark design system, and dual distribution as both an **npm package** (CLI, Node/TS API, Shadow DOM Web Component) and an **Agent Skill**.

![Viewer walkthrough using real captures of the bundled viewer](docs/preview.png)

## Install

### As an npm package / CLI (Node.js 22+, zero dependencies)

```sh
npm install ui-journey-review
# or run directly without installing:
npx ui-journey-review --help
```

### As an Agent Skill

```sh
npx skills add BIAsia/ui-journey-review --skill ui-journey-review
```

Or copy `skills/ui-journey-review` into your agent's skill directory (keep `scripts`, `references`, `assets`, and `agents` together).

---

## CLI

```sh
# Scaffold a starter journey.json with $schema autocomplete
npx ui-journey-review init my-review

# Validate graph, assets, Light/Dark pairs, provenance, and SHA-256 checksums
npx ui-journey-review validate site/journey.json

# Build a portable static review site (zero backend, zero external requests)
npx ui-journey-review build site/journey.json --output dist/site

# Build and serve locally in one step
npx ui-journey-review preview site/journey.json
```

---

## Programmatic Node / TypeScript API

Use `defineJourney`, `layoutJourney`, `validateJourney`, and `buildJourney` from Playwright, E2E scripts, or CI pipelines—no manual coordinate math, image dimension parsing, or SHA-256 hashing required:

```ts
import { buildJourney, defineJourney, layoutJourney } from 'ui-journey-review';

const spec = defineJourney({
  id: 'checkout-flow',
  title: 'Checkout Flow Review',
  subtitle: 'Light & Dark captures from Playwright',
  screens: {
    cart: {
      title: 'Cart',
      platform: 'desktop-web',
      variants: {
        light: { src: 'assets/cart-light.png' },
        dark: { src: 'assets/cart-dark.png' },
      },
    },
    confirm: {
      title: 'Order confirmed',
      platform: 'desktop-web',
      variants: {
        light: { src: 'assets/confirm-light.png' },
        dark: { src: 'assets/confirm-dark.png' },
      },
    },
  },
  nodes: [
    { id: 'cart', kind: 'screen', screen: 'cart', title: 'Review cart', nextLabel: 'Pay' },
    { id: 'confirm', kind: 'screen', screen: 'confirm', title: 'Confirmed' },
  ],
});

const journey = await layoutJourney(spec, {
  baseDir: './review',
  defaultProvenance: {
    sourceRevision: process.env.GITHUB_SHA ?? 'local',
    device: 'Chromium 1280x820',
    runtime: 'Playwright',
    locale: 'en',
    captureDate: new Date().toISOString(),
    fixture: false,
  },
});

await buildJourney({ input: journey, baseDir: './review', output: './dist/review' });
```

---

## Embeddable Web Component (`<ui-journey-review>`)

Embed the interactive canvas directly inside React 19, Vue, Svelte, Astro, Storybook, or plain HTML. Styles are 100% isolated inside Shadow DOM, and host URL/history stays untouched unless `sync-url` is explicitly enabled:

```html
<script type="module">
  import 'ui-journey-review/viewer';
  import fontUrl from 'ui-journey-review/mona-sans.woff2?url';

  const el = document.querySelector('ui-journey-review');
  el.setAttribute('font-url', fontUrl);
  el.data = journeyJson;

  el.addEventListener('journey-screen-select', (e) => console.log(e.detail.node));
  el.addEventListener('journey-theme-change', (e) => console.log(e.detail.theme));
</script>

<ui-journey-review theme="light" style="display:block; height:720px;"></ui-journey-review>
```

Or mount imperatively with `mountJourney(container, data, options)` from `ui-journey-review/viewer` (returns `{ destroy, setTheme, getTheme, fit, focusNode, openDetail, closeDetail, expandBranch, collapseBranch }`).

### Package Subpath Exports

| Import | Purpose |
| --- | --- |
| `ui-journey-review` | `buildJourney`, `validateJourney`, `layoutJourney`, `defineJourney`, `inspectImage` |
| `ui-journey-review/viewer` | `<ui-journey-review>` (`UIJourneyReviewElement`), `mountJourney`, `registerJourneyElement`, `VIEWER_CSS` |
| `ui-journey-review/viewer.css` | Standalone stylesheet for custom light-DOM setups |
| `ui-journey-review/mona-sans.woff2` | Bundled GitHub Mona Sans variable font (SIL OFL-1.1) |
| `ui-journey-review/schema.json` | JSON Schema (Draft 2020-12) for editor & agent validation |

---

## Agent Skill Usage

```text
Use $ui-journey-review to show the feature you just built as a user flow.
Include the entry point, real screenshots, branches, errors, and retries.
Keep the review read-only and identify anything you could not verify.
```

The Python fallback exporter (`skills/ui-journey-review/scripts/build.py`) remains bundled inside the skill for Python-only environments and shares the exact same viewer runtime and validation contract.

## Live Intro Site

The project's [intro site](site/README.md) is a live 44-screen (88 Light/Dark Retina capture) cross-platform review built from real native iOS (`Offloop.app` on iPhone 17 Pro, iOS 27.0) and in-product macOS Electron Local Agent flows—with 7 collapsible branches, error states, confirmation modals, and dual themes on one canvas:

```sh
npx ui-journey-review preview site/journey.json
```

## Development & Verification

Requires **Node.js 22+**, **Python 3.10+**, and Chrome/Chromium (set `CHROME_PATH` if needed). Zero `npm install` required:

```sh
npm run sync          # Sync src/viewer -> styles.js & skills/ui-journey-review/scripts/
npm test              # Runs Python (14), Node (builder/layout/CLI/exports), and Chrome (standalone + Shadow DOM) suites
npm run pack:check    # Preview published tarball contents and size
```

## License

[MIT](LICENSE). Bundled Mona Sans font is licensed under SIL OFL-1.1.
