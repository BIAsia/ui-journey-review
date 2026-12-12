# Intro site

The project's introduction, built as a journey with the bundled viewer: why a review takes this form, how the skill works, how the skill and the viewer fit together, how to use them, and every state the viewer can show. It lives outside `skills/` so installing the skill does not copy it.

```sh
python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site
python3 -m http.server 43192 --bind localhost --directory dist/site
```

Open [localhost:43192](http://localhost:43192). `dist/` is not committed; build into a fresh folder before publishing.

## Files

| File | Owner |
| --- | --- |
| `journey.json` | The site. `graph`, `branches` and `nodeAliases` are written by `layout.py`; `screens` by `capture.mjs` |
| `layout.py` | Canvas layout and all text. Edit content here, then `python3 site/layout.py site/journey.json` |
| `capture.mjs` | Recaptures every state from the real viewer in both themes: `node site/capture.mjs` (Node 22+, Chrome) |
| `capture-manifest.json` | Source fingerprint of the runtime and fixtures the captures were taken with |
| `assets/` | The captures. Never edit or substitute them by hand |

Recapture after any change to `journey.js`, `journey.css` or the bundled examples, then rebuild. The captures show the viewer rendering the bundled example fixtures; they are not product acceptance evidence. `layout.py` places nodes from measured heights; after changing text, measure the rendered `.journey-node` heights and pass them as a JSON file (`{"node-id": height}`) to keep connectors on their nodes.

## Coverage

| Chapter | Nodes |
| --- | --- |
| Why a journey of real captures | `intro`, `canvas`, `detail` |
| How the skill works | `skill`, then `scope` → `map` → `capture` → `assemble` → `inspect` |
| Skill and viewer together | `agent` → `valid` → `exported` → `outline` → `review`; `valid` → `rejected` |
| How to use | `install` → `prompt` → `build` → `checks` |
| Every viewer state | `states` and its two state sets |

Every viewer component and state appears, either live or as a capture.

| Component / state | Live on the site | Capture (node) |
| --- | --- | --- |
| Header: title, subtitle | Always | Every capture |
| Header: Collapse branch | After expanding a state set | Branch expanded (`st-branch`) |
| Theme switch, Light and Dark | Header | Every capture has both themes |
| Zoom controls, Fit | Bottom right | Every desktop capture |
| Zoom out disabled at 5% / in at 150% | Zoom to either limit | `st-zoom-min`, `st-zoom-max` |
| Screen node: rest, hover | Every screenshot | `st-hover` |
| Screen node: focus | Expanding a branch or following a `?node=` link focuses a screen | `st-branch` |
| Screen node: failed image | Not live (the site's captures are verified) | `st-failed` |
| Screen node in a branch | Both state sets | — |
| Decision node | `valid` | `outline` |
| Text node | The skill's five steps and the build chain | `outline` |
| Edge label, neutral connector | Every connector | — |
| Error connector | `valid` → `rejected` | `outline` |
| Branch trigger, collapsed and expanded | Under `states` | `st-branch` |
| Screen hotspot | Not live | `st-hotspot` |
| Detail: outline, Prev / Next | Click any screenshot | `detail` |
| Detail with branch actions | Open the `states` screenshot | `detail` |
| Detail at first / last screen | Open the first or last screenshot | `st-detail-first`, `st-detail-last` |
| Deep links `?node=` / `?detail=` | Links in the intro note | `st-narrow-node` |
| Narrow window: More menu | ≤600 px, after expanding a set | `st-narrow-more` |
| Narrow window: detail without outline | ≤1023 px | `st-narrow-detail` |
| Note node | Intro, the skill, and the four usage steps | — |
| Unreadable journey data | Not live | `st-unavailable` |
