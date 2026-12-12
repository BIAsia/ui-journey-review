# Intro site

The project's introduction, built as one continuous, single-spine user journey using only the viewer's core primitives (`screen`, `decision`, `text`) — zero prose/code note walls. It lives outside `skills/` so installing the skill does not copy it.

```sh
python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site
python3 -m http.server 43192 --bind localhost --directory dist/site
```

Open [localhost:43192](http://localhost:43192). `dist/` is not committed; build into a fresh folder before publishing.

## Files

| File | Owner |
| --- | --- |
| `journey.json` | The site. `graph`, `branches` and `nodeAliases` are written by `layout.py`; `screens` by `capture.mjs` |
| `layout.py` | Single-spine narrative layout and copy. Edit content here, then `python3 site/layout.py site/journey.json` |
| `capture.mjs` | Recaptures every state from the real viewer in both themes: `node site/capture.mjs` (Node 22+, Chrome) |
| `capture-manifest.json` | Source fingerprint of the runtime and fixtures the captures were taken with |
| `assets/` | The captures. Never edit or substitute them by hand |

## Narrative spine

`start` ("Your agent shipped UI") → `verify` ("Real captures, both themes?") → `canvas` ("One canvas, real pixels") → `detail` ("Inspect full size") → `outline` ("Every path, including failure") → `exported` ("One static folder"), with an explicit error refusal (`verify` → `rejected`: "Build stops") and two expandable state branches hanging directly off `canvas` and `detail`. The install command and GitHub link live unobtrusively in the header.
