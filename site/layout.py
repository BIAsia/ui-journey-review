"""Lay out the intro site's canvas: writes the graph, branches and aliases of site/journey.json.

Screens are written by site/capture.mjs and kept as they are. Run from the repository root:
    python3 site/layout.py site/journey.json [measured-heights.json]
Connectors are authored here as straight runs between neighbours; heights come from the rendered site."""
import json, sys
from pathlib import Path
out = Path(sys.argv[1])
existing = json.loads(out.read_text()) if out.exists() else {}
# Rendered node heights (px) at the time of writing; pass a fresh measurement as argv[2] after changing text.
H = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else {"intro":292,"canvas":348,"detail":348,"evidence":230,"describe":472,"valid":76,"exported":103,"rejected":103,"outline":348,"explore":210,"install":198,"prompt":275,"build":217,"checks":217,"states":400,"st-hover":364,"st-branch":364,"st-zoom-min":364,"st-failed":364,"st-hotspot":364,"st-zoom-max":364,"st-detail-first":364,"st-detail-last":364,"st-unavailable":364,"st-narrow-more":559,"st-narrow-node":559,"st-narrow-detail":559}

def h(id, default): return H.get(id, default)
SCREEN_TOP = 69  # title + state + gap above the image (measured)
def mid(id, y, default):  # vertical centre of a screenshot image
    return y + SCREEN_TOP + (h(id, default) - SCREEN_TOP) / 2

nodes, edges = [], []
def node(**n): nodes.append(n); return n
def edge(a, b, pts, label=None, at=None, tone=None, into=edges):
    e = {'from': a, 'to': b, 'points': pts}
    if label: e['label'] = label; e['labelAt'] = at
    if tone: e['tone'] = tone
    into.append(e)
def hline(a, b, ax, bx, y, label=None, into=edges, dy=-22):
    edge(a, b, [[ax + 12, y], [bx - 12, y]], label, [round((ax + bx) / 2), y + dy] if label else None, into=into)

GH = 'https://github.com/BIAsia/ui-journey-review'
# Row 1 — what it does
R1 = 120
node(id='intro', kind='note', x=80, y=R1, width=400, title='UI Journey Review',
     body=['Ask your coding agent to show what it built as a user flow.',
           'Screenshots, actions, decisions, errors and retries, connected on one canvas: a familiar design-review format for interfaces an agent built.',
           'This site is itself a journey, built with the same viewer. Drag to pan, pinch or Ctrl/⌘ + scroll to zoom, and click any screenshot to step through them all.'],
     links=[{'label': 'How it works', 'href': '?node=describe'}, {'label': 'How to use', 'href': '?node=install'},
            {'label': 'Every viewer state', 'href': '?node=states'}, {'label': 'GitHub', 'href': GH}])
node(id='canvas', kind='screen', screen='canvas-fit', x=600, y=R1, width=440, title='One canvas for the whole flow',
     state='Real captures, joined by the actions between them')
node(id='detail', kind='screen', screen='detail-actions', x=1160, y=R1, width=440, title='Every screenshot opens full size',
     state='Step through every screen; branch actions sit between Prev and Next')
node(id='evidence', kind='note', x=1720, y=R1, width=400, title='Evidence, not mockups',
     body=['Each screen is a real capture with a light and dark pair, a checksum and provenance: source revision, device, runtime, locale, date and fixture status.',
           'A schematic flow stays labelled as one. A successful build proves structure and checksums, never that the product works.'],
     links=[{'label': 'Capture guide', 'href': GH + '/blob/main/skills/ui-journey-review/references/capture-and-review.md'}])
y1 = round(mid('canvas', R1, 348))
hline('intro', 'canvas', 80 + 400, 600, y1, 'Show what was built')
hline('canvas', 'detail', 600 + 440, 1160, y1, 'Click a screenshot')
hline('detail', 'evidence', 1160 + 440, 1720, y1, 'Check its source')

# Row 2 — how it works
R2 = R1 + max(h('intro', 420), h('evidence', 300), 400) + 140
node(id='describe', kind='note', x=80, y=R2, width=440, title='1 · Describe the journey',
     body=['The agent writes journey.json: screen, decision, text and note nodes at canvas positions, edges with optional labels and an error tone, optional branches, and aliases for deep links.'],
     code=[{'label': 'journey.json (shape)', 'text': '{\n  "schemaVersion": 2,\n  "id": "checkout", "title": "Checkout",\n  "screens": {\n    "cart": { "variants": { "light": …, "dark": … }}\n  },\n  "graph": {\n    "width": 1200, "height": 600,\n    "nodes": [ … ], "edges": [ … ]\n  },\n  "branches": [ … ]\n}'}],
     links=[{'label': 'Format guide', 'href': GH + '/blob/main/skills/ui-journey-review/references/journey-format.md'}])
DEC_Y = R2 + 170
node(id='valid', kind='decision', x=600, y=DEC_Y, width=180, title='build.py:\nvalid journey?')
dec_mid = DEC_Y + 38
edge('describe', 'valid', [[520 + 12, dec_mid], [600 - 12, dec_mid]], 'Build', [560, dec_mid - 22])
node(id='exported', kind='text', x=880, y=dec_mid - 62, width=280, title='Static export',
     state='index.html · journey.js · journey.css · images · build-manifest.json')
edge('valid', 'exported', [[780 + 10, dec_mid], [880 - 12, dec_mid]], 'Yes', [830, dec_mid - 22])
node(id='rejected', kind='text', x=880, y=dec_mid + 150, width=280, title='Build stops',
     state='The message names the broken field, checksum or reference')
edge('valid', 'rejected', [[690, dec_mid + 38 + 10], [690, dec_mid + 150 + 52], [880 - 12, dec_mid + 150 + 52]], 'No', [690, dec_mid + 110], tone='error')
node(id='outline', kind='screen', screen='outline-fit', x=1280, y=R2, width=440, title='Open it in any browser',
     state='No backend, packages or API key; fonts load from Google Fonts')
o_mid = round(mid('outline', R2, 348))
hline('exported', 'outline', 1160, 1280, dec_mid, 'Serve it')
node(id='explore', kind='note', x=1840, y=R2, width=400, title='2 · Explore it',
     body=['Drag from blank canvas or a screenshot to pan. Pinch, or Ctrl/⌘ + scroll, to zoom; Fit shows everything.',
           'The URL owns the view: ?node=ID locates a node and ?detail=ID opens its screenshot. Escape, the empty overlay or browser Back close a detail and return to where you were.'],
     links=[{'label': '?node=outline', 'href': '?node=outline'}, {'label': '?detail=detail', 'href': '?detail=detail'}])
hline('outline', 'explore', 1280 + 440, 1840, o_mid, 'Review it')

# Row 3 — how to use
R3 = R2 + max(h('describe', 430), h('explore', 300), 400) + 140
node(id='install', kind='note', x=80, y=R3, width=440, title='Install the skill',
     body=['With the Skills CLI (Node.js 22.20+), or copy skills/ui-journey-review into your agent\'s skill directory.'],
     code=[{'label': 'Terminal', 'text': 'npx skills add BIAsia/ui-journey-review \\\n  --skill ui-journey-review'}])
node(id='prompt', kind='note', x=640, y=R3, width=460, title='Ask your agent',
     body=['The skill traces the real flow, captures both themes and records what it could not verify.'],
     code=[{'label': 'Prompt', 'text': 'Use $ui-journey-review to show the feature you just built as a user flow.\nInclude the entry point, real screenshots, branches, errors, and retries.\nKeep the review read-only and identify anything you could not verify.'}])
node(id='build', kind='note', x=1220, y=R3, width=500, title='Build and preview',
     body=['Python 3.10+ and a modern browser. Export to a fresh folder before sharing.'],
     code=[{'label': 'Terminal', 'text': 'python3 skills/ui-journey-review/scripts/build.py \\\n  path/to/journey.json --output dist/review\npython3 -m http.server 43192 --bind localhost \\\n  --directory dist/review'}])
node(id='checks', kind='note', x=1840, y=R3, width=480, title='Run the checks',
     body=['The exporter tests need Python; the viewer suite drives real input in headless Chrome with Node.js 22+.'],
     code=[{'label': 'Terminal', 'text': 'cd skills/ui-journey-review/scripts\npython3 -m unittest test_build.py\nnode --test test_journey.mjs'}])
y3 = R3 + 60
hline('install', 'prompt', 520, 640, y3, 'Then')
hline('prompt', 'build', 1100, 1220, y3, 'It builds')
hline('build', 'checks', 1720, 1840, y3, 'Changing it?')

# Row 4 — every viewer state
R4 = R3 + max(h('prompt', 300), h('build', 300), h('checks', 300), h('install', 260)) + 160
node(id='states', kind='screen', screen='canvas-fit', x=80, y=R4, width=440, title='Every state the viewer can show',
     state='Expand a set below to see each state, captured from the bundled examples')
s_mid = round(mid('states', R4, 400))
G = 540  # grid pitch
SH = h('st-branch', 348)
rowA = [('st-hover', 'screen-hover', 'Pointer over a screenshot', 'Its frame darkens; a click opens the detail'),
        ('st-branch', 'branch-expanded', 'Branch expanded', 'Header adds Collapse; the first new screen takes focus'),
        ('st-zoom-min', 'zoom-min', 'Zoomed out to 5%', 'Zoom out is disabled at the limit'),
        ('st-failed', 'screen-failed', 'Screenshot failed to load', 'Click to retry in place'),
        ('st-hotspot', 'hotspot-hover', 'Hotspot on a screenshot', 'Outlined on hover; expands its branch'),
        ('st-zoom-max', 'zoom-max', 'Zoomed in to 150%', 'Zoom in is disabled at the limit')]
A_X, A_Y = 640, R4
branchA = {'id': 'canvas-states', 'from': 'states', 'title': 'Canvas states', 'action': 'Explore canvas states', 'nodes': [], 'edges': []}
for i, (id, scr, title, state) in enumerate(rowA):
    branchA['nodes'].append({'id': id, 'kind': 'screen', 'screen': scr, 'x': A_X + (i % 3) * G, 'y': A_Y + (i // 3) * (SH + 120), 'width': 440, 'title': title, 'state': state})
hline('states', 'st-hover', 520, A_X, s_mid, 'Each from the fitted canvas', into=branchA['edges'])
branchA['bounds'] = {'x': 40, 'y': A_Y - 60, 'width': A_X + 3 * G - 40, 'height': 2 * (SH + 120) + 60}

B_Y = R4 + max(h('states', 400), 2 * (SH + 120)) + 100
rowB = [('st-detail-first', 'detail-first', 'Detail at the first screen', 'Prev is disabled; the outline marks the open screen', 440),
        ('st-detail-last', 'detail-last', 'Detail at the last screen', 'Next is disabled; branch screens indent under their source', 440),
        ('st-unavailable', 'unavailable', 'Unreadable journey data', 'The viewer says so instead of a blank page; it stays light', 440),
        ('st-narrow-more', 'narrow-more', 'Narrow window', 'Branch actions move into More', 220),
        ('st-narrow-node', 'narrow-node', 'Deep link in a narrow window', '?node= fits that screen', 220),
        ('st-narrow-detail', 'narrow-detail', 'Detail in a narrow window', 'The outline hides; Prev and Next stay', 220)]
branchB = {'id': 'layout-states', 'from': 'states', 'title': 'Detail and layout states', 'action': 'Explore detail and layouts', 'nodes': [], 'edges': []}
for i, (id, scr, title, state, w) in enumerate(rowB):
    x = A_X + (i % 3) * (G if i < 3 else 320)
    y = B_Y + (i // 3) * (SH + 120)
    branchB['nodes'].append({'id': id, 'kind': 'screen', 'screen': scr, 'x': x, 'y': y, 'width': w, 'title': title, 'state': state})
b_mid = round(mid('st-detail-first', B_Y, 348))
edge('states', 'st-detail-first', [[300, R4 + h('states', 400) + 12], [300, b_mid - 16], [316, b_mid], [A_X - 12, b_mid]], 'Each from the fitted canvas', [440, b_mid - 22], into=branchB['edges'])
branchB['bounds'] = {'x': 40, 'y': R4 - 60, 'width': A_X + 3 * G - 40, 'height': (B_Y - R4) + SH + 120 + h('st-narrow-more', 560) + 120}

width = max(n['x'] + n['width'] for n in nodes) + 80
height = R4 + h('states', 400) + 80
data = {'schemaVersion': 2, 'id': 'ui-journey-review', 'title': 'UI Journey Review',
        'subtitle': 'Show what your agent built as a user flow',
        'screens': existing.get('screens', {}),
        'graph': {'width': width, 'height': height, 'nodes': nodes, 'edges': edges},
        'branches': [branchA, branchB],
        'nodeAliases': {'what': 'intro', 'how-it-works': 'describe', 'use': 'install'}}
out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
print('canvas', width, height)
