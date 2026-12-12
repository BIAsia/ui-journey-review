# Journey format

The builder's `validate` function is the authoritative executable contract. This guide explains authoring; it is not a second schema implementation.

## Root and graph

Use `schemaVersion: 2`, nonempty `id` and `title`, optional `subtitle`, optional `platform` (`desktop-web` or `mobile`, the default for every screen), a `screens` object, and a `graph` with positive `width`/`height`, nonempty `nodes`, and `edges`.

Nodes have a unique CSS-safe `id` (start with a letter; then letters, digits, `_`, or `-`), `kind` (`screen`, `decision`, `text`, or `note`), `title`, nonnegative `x`/`y`, optional positive `width`, and optional `state`. A screen node also references a key in `screens` via `screen`.

Edges have `from`, `to`, and at least two `[x, y]` route points. Optional `label` requires `labelAt: [x, y]`. `tone` is `neutral` by default or `error` for an explicit failure/refusal. Coordinates are authored in canvas units; connectors do not automatically route around nodes.

The runnable [flow outline](../assets/examples/flow-outline/journey.json) intentionally has `screens: {}`. It demonstrates graph structure only and does not claim product verification.

## Notes

A `note` explains rather than represents a state: what a part of the canvas shows, how something works, or a command to run. Use it sparingly beside the flow; a review's actual states stay screens, decisions, and text nodes. Give it a `width`; its height follows the content. Optional fields:

| Field | Meaning |
| --- | --- |
| `body` | List of paragraphs (plain text) |
| `code` | List of `{label?, text}` blocks, shown preformatted with a Copy button; where the clipboard is unavailable, Copy selects the text instead |
| `links` | List of `{label, href}`. `href` is either an `https://` URL, which opens in a new tab, or `?node=ID` / `?detail=ID` naming a node or alias in this journey (`?detail=` must name a screen), which moves within the canvas like a deep link and keeps browser Back |

Text is always rendered as text, never as HTML.

## Screens and provenance

Each screen uses a `title` and exactly two `variants`: `light` and `dark`. Optional `historical: true` and `versionLabel` identify old captures. Optional `platform` (`desktop-web` or `mobile`) overrides the journey's; with neither, a portrait light capture (taller than wide) is `mobile` and anything else is `desktop-web`. The platform sets the card shape: desktop web captures get 16px corners, mobile captures 32px, and in the screenshot detail only a mobile card scales its corners with the enlarged image. Both use smooth corners where the browser supports `corner-shape`. Each variant has:

| Field | Meaning |
| --- | --- |
| `src` | Local relative path beginning with `assets/`; PNG, JPEG, or WebP |
| `width`, `height` | Original image dimensions, before viewer scaling |
| `sha256` | SHA-256 of the actual file bytes |
| `provenance.sourceRevision` | Actual captured source/build identifier |
| `provenance.device` | Device or browser viewport description |
| `provenance.runtime` | Browser, simulator, or app runtime version |
| `provenance.locale` | Actual product locale |
| `provenance.captureDate` | Actual capture date, preferably with time zone |
| `provenance.fixture` | Boolean: whether this is fixture evidence |
| `provenance.theme` | Exactly the containing variant's theme |

External URLs, absolute image paths, traversal, missing assets, and checksum mismatches are rejected. The builder does not inspect pixels, verify image dimensions, authenticate provenance, or judge whether a screenshot actually depicts the declared state. Check these before export. Do not put private absolute paths or account identifiers into public provenance.

See the bundled [viewer walkthrough](../assets/examples/viewer-walkthrough/journey.json) for a complete screen-based example using real browser captures of this viewer itself.

## Optional branches

Each `branches[]` entry has a unique `id`, `from` referencing a main-graph **screen** node, nonempty `title` and `action`, `bounds: {x, y, width, height}`, nonempty `nodes`, and `edges`.

Branch nodes use global canvas coordinates. Branch edges can reference their own nodes or main nodes, but cannot depend on another collapsed branch. Main edges cannot refer to hidden branch nodes. An optional `hotspot: [x, y, width, height]` uses percentages within the source screenshot, stays within 0–100, and corresponds to a real action region; omit it when no such region exists.

`nodeAliases` optionally maps old links or short names to actual node IDs. `?node=ID` locates a node, fitting it to the available window, and expands its containing branch when needed. `?detail=ID` opens that screenshot enlarged.

## Viewer state

`journey.js` keeps each piece of canvas state with one owner; journey data never patches it from outside.

- **Canvas view.** Without a `?node=` or `?detail=` link the canvas opens at 100% from its top-left corner. Fit to screen shows the whole canvas, centred when narrower than the window, and keeps fitting as the window resizes until the reader zooms or pans. Zoom in/out and pinch stop following the window.

- **Screenshot detail.** Opening a screenshot pushes one history entry (`?detail=ID`). The detail fills the window: an outline of every screen (main-path screens, each followed by the screens of the branches it opens), the enlarged screenshot, and Prev, the screen's branch actions and Next below it. Prev, Next and the outline replace `?detail=` within that one entry, expanding a branch on the canvas when they reach one of its screens. Escape, a click on the empty overlay, a branch action, browser Back, and a trackpad swipe all converge on one finish: restore the canvas position the detail covered, return focus to the screenshot without scrolling, and remove the entry. Forward reopens it. A `?detail=` link, including a detail restored by a reload, opens directly and closes in place without leaving the page. A `detail` value that names no screenshot is removed. Only a change to `?node=` relocates the canvas; opening or closing a detail never refits it.
- **Note links.** A `?node=` link is one history entry and moves focus to the node it locates; the entry it leaves keeps the reader's view, fitted or not, so Back returns there instead of to the default view. Following the link already in the URL relocates without a new entry. A `?detail=` link opens the screenshot like a click, and focus returns to the link.
- **Camera & pan gesture.** The canvas runs on a GPU-composited 2D virtual camera (`matrix(scale, 0, 0, scale, x, y)`) with generous soft elastic bounds (rubber-band resistance and analytical spring-back) so dragging works freely even when fitted to screen. Drag from blank canvas or from a screenshot (text in a note stays selectable, while Space + drag or middle-mouse pans anywhere); a click or keyboard activation still enlarges screenshots, and a drag never does. Fast flicks glide with exponential deceleration inertia and can be caught mid-flight without accidentally opening a screenshot. Multi-touch supports 1-finger panning and 2-finger pinch-zoom + pan with seamless 2-to-1 finger handoff. Releasing anywhere, a move with no button pressed (the release happened outside the page), window blur, page hide, and opening a detail all end an active gesture, so hovering never moves the canvas.
- **Zoom, navigation & flight.** Two-finger trackpad scroll and mouse wheel pan the canvas in 2D (`Shift + wheel` pans horizontally). Ctrl/Command + wheel, trackpad pinch, touch pinch, and Safari gesture events zoom the canvas anchored to the pointer anywhere on the page; discrete wheel steps and zoom buttons animate with focal-locked log-space springs. Fit to screen, branch expand/collapse, note links, and empty-canvas double-click fly along a van Wijk & Nuij hyperbolic geodesic trajectory (skipped under `prefers-reduced-motion: reduce`). Keyboard navigation supports Arrow keys (`Shift` for larger steps), `+`/`-`, `1` (100%), `0` (Fit), and Spacebar hand panning. While a detail is open, pinch/Ctrl+wheel and double-click magnify only its screenshot with drag-to-pan inside the frame, and reset when the detail closes or changes. The page itself is never zoomed, so the header and zoom controls stay in view after a detail closes.

## Output and limits

Export includes `index.html`, `journey-data.js`, `journey.js`, `journey.css`, referenced images, and `build-manifest.json`. The manifest records input/runtime hashes and the number of distinct copied asset paths. Serve the entire directory together. No backend, analytics, or dependency installation is required. The only remote requests are the typefaces (Inter and Mona Sans) from Google Fonts, which see the viewer's IP address and page origin; offline or when blocked, the viewer renders with system fonts. Note this when a review contains private captures.

Use only trusted, locally authored JSON and dedicated output folders without symlinks. This CLI is not a hardened service for untrusted uploads. Files already in an output folder are not pruned; create a fresh directory before publishing so older assets cannot leak into a new review.
