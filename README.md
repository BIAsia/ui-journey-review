# ui-journey-review

**Review UI user flows on an interactive pan-and-zoom canvas.**

Connect screenshots, actions, decisions, errors, and collapsible branches into a single portable review canvas—with a zero-dependency Node CLI, typed programmatic API, Shadow DOM Web Component (`<ui-journey-review>`), JSON Schema, and self-hosted Mona Sans (SIL OFL-1.1).

## Install

Requires **Node.js 22+**. Zero runtime dependencies.

```sh
npm i ui-journey-review
```

### Enable automatic Agent Skill discovery

This package ships the lightweight `ui-journey-review` Agent Skill (`SKILL.md` + `references/`, ~18 KB, declared via `package.json#agents.skills` per the `agentskills.io` convention). After installing the package, link it into your project's agent skills folder so Claude Code, Codex, Cursor, or Antigravity automatically uses it when you ask for a user journey review:

```sh
npx ui-journey-review install-skill              # installs to .agents/skills/ui-journey-review
npx ui-journey-review install-skill --target all # installs to .agents/, .claude/, and .cursor/
```

(Tools like `npm-skills` and `skillpm` also auto-discover it directly from `node_modules/ui-journey-review/skills/ui-journey-review`.)

---

## CLI

```sh
# Scaffold a starter journey.json with $schema autocomplete
npx ui-journey-review init my-review

# Validate graph, local assets, Light/Dark pairs, provenance, and SHA-256 checksums
npx ui-journey-review validate my-review/journey.json

# Build a self-contained static site (zero backend, zero external requests)
npx ui-journey-review build my-review/journey.json --output dist/review

# Build and serve locally in one step
npx ui-journey-review preview my-review/journey.json
```

---

## Programmatic Node / TypeScript API

Use `defineJourney`, `layoutJourney`, `validateJourney`, and `buildJourney` from Playwright, E2E scripts, or CI pipelines—automatic spine & non-overlapping branch layout, PNG/JPEG/WebP dimension parsing, and SHA-256 hashing included:

```ts
import { buildJourney, defineJourney, layoutJourney } from 'ui-journey-review';

const spec = defineJourney({
  id: 'checkout-flow',
  title: 'Checkout Flow Review',
  subtitle: 'Light & Dark captures',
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

Embed the interactive canvas directly inside React 19, Vue, Svelte, Astro, Storybook, or plain HTML. Styles are isolated in Shadow DOM and host URL/history stays untouched unless `sync-url` is explicitly set:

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

Or mount imperatively via `mountJourney(container, data, options)` from `ui-journey-review/viewer`, which returns `{ destroy, setTheme, getTheme, fit, focusNode, openDetail, closeDetail, expandBranch, collapseBranch }`.

### Package Exports

| Import | Purpose |
| --- | --- |
| `ui-journey-review` | `buildJourney`, `validateJourney`, `layoutJourney`, `defineJourney`, `inspectImage` |
| `ui-journey-review/viewer` | `<ui-journey-review>` (`UIJourneyReviewElement`), `mountJourney`, `registerJourneyElement`, `VIEWER_CSS` |
| `ui-journey-review/viewer.css` | Standalone stylesheet for custom light-DOM setups |
| `ui-journey-review/mona-sans.woff2` | Self-hosted Mona Sans variable font (SIL OFL-1.1) |
| `ui-journey-review/schema.json` | JSON Schema (Draft 2020-12) for editor & CI validation |
| `ui-journey-review/skill` | Bundled `SKILL.md` entry point for AI coding agents |

---

## Development

Requires **Node.js 22+**, **Python 3.10+**, and Chrome/Chromium (set `CHROME_PATH` if needed). Zero `npm install` required:

```sh
npm run sync          # Sync src/viewer -> styles.js & skill runtime
npm test              # Runs Python, Node, and Headless Chrome test suites
npm run pack:check    # Inspect published npm tarball contents
```

> Prefer installing only the skill from GitHub? `npx skills add BIAsia/ui-journey-review --skill ui-journey-review` also works directly against this repository.

## License

[MIT](LICENSE). Bundled Mona Sans font is licensed under SIL OFL-1.1.
