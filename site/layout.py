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
SKILL = GH + '/blob/main/skills/ui-journey-review/'
# Row 1 — why this form, and what it looks like
R1 = 120
node(id='intro', kind='note', x=80, y=R1, width=400, title='UI Journey Review',
     body=['Product reviews have long been read as a user journey: screens joined by the actions between them, with branches and errors. '
           'This library keeps that familiar form, but fills it with what was actually built: real screenshots in both themes, failures and retries, and a note of anything not verified.',
           'This site is itself a journey. Drag to pan, pinch or Ctrl/⌘ + scroll to zoom, and click any screenshot.'],
     links=[{'label': 'The skill', 'href': '?node=skill'}, {'label': 'How to use', 'href': '?node=install'},
            {'label': 'Every viewer state', 'href': '?node=states'}, {'label': 'Open a screenshot', 'href': '?detail=canvas'},
            {'label': 'GitHub', 'href': GH}])
node(id='canvas', kind='screen', screen='canvas-fit', x=600, y=R1, width=440, title='One canvas for the whole flow',
     state='Real captures, joined by the actions between them')
node(id='detail', kind='screen', screen='detail-actions', x=1160, y=R1, width=440, title='Every screenshot opens full size',
     state='Step through every screen with Prev and Next')
y1 = round(mid('canvas', R1, 348))
hline('intro', 'canvas', 80 + 400, 600, y1, 'Show what was built')
hline('canvas', 'detail', 600 + 440, 1160, y1, 'Click a screenshot')

# Row 2 — how the skill works (SKILL.md)
R2 = R1 + max(h('intro', 300), 348) + 140
node(id='skill', kind='note', x=80, y=R2, width=400, title='The skill',
     body=['An agent skill that turns a finished feature into a reviewable journey. It only reads the product; publishing the result is a separate step.'],
     links=[{'label': 'SKILL.md', 'href': SKILL + 'SKILL.md'}, {'label': 'Capture guide', 'href': SKILL + 'references/capture-and-review.md'}])
steps = [('scope', 'Scope', 'Task, entry point, revision'), ('map', 'Map', 'Shortest path, then real branches'),
         ('capture', 'Capture', 'Real UI, both themes, provenance'), ('assemble', 'Build', 'journey.json, then build.py'),
         ('inspect', 'Inspect', 'Walk every path, list the gaps')]
SY = R2 + 30
for i, (id, title, state) in enumerate(steps):
    node(id=id, kind='text', x=600 + i * 330, y=SY, width=220, title=title, state=state)
sy = SY + round(h('scope', 103) / 2)
hline('skill', 'scope', 480, 600, sy, 'Five steps')
for i in range(len(steps) - 1):
    hline(steps[i][0], steps[i + 1][0], 600 + i * 330 + 220, 600 + (i + 1) * 330, sy)

# Row 3 — skill and viewer together
R3 = R2 + max(h('skill', 200), h('scope', 103)) + 140
node(id='agent', kind='text', x=80, y=R3 + 128, width=240, title='Your agent, with the skill',
     state='journey.json · captures · REVIEW.md')
o_mid = round(mid('outline', R3, 348))
node(id='valid', kind='decision', x=420, y=o_mid - 38, width=180, title='build.py:\nvalid journey?')
hline('agent', 'valid', 320, 420, o_mid, 'Build')
node(id='exported', kind='text', x=700, y=o_mid - 52, width=220, title='Static export', state='No backend or packages')
hline('valid', 'exported', 600, 700, o_mid, 'Yes')
node(id='rejected', kind='text', x=700, y=o_mid + 150, width=220, title='Build stops', state='Says what is invalid')
edge('valid', 'rejected', [[510, o_mid + 38 + 10], [510, o_mid + 150 + h('rejected', 103) / 2], [700 - 12, o_mid + 150 + h('rejected', 103) / 2]], 'No', [510, o_mid + 110], tone='error')
node(id='outline', kind='screen', screen='outline-fit', x=1020, y=R3, width=440, title='The viewer',
     state='Pan, zoom, branches and deep links in any browser')
hline('exported', 'outline', 920, 1020, o_mid, 'Open')
node(id='review', kind='text', x=1560, y=o_mid - 52, width=220, title='You review', state='Every path, every state')
hline('outline', 'review', 1460, 1560, o_mid)
# agent sits on the same line as the chain
for n in nodes:
    if n['id'] == 'agent': n['y'] = o_mid - round(h('agent', 103) / 2)

# Row 4 — how to use
R4U = R3 + max(348, o_mid - R3 + 150 + h('rejected', 103)) + 140
node(id='install', kind='note', x=80, y=R4U, width=440, title='Install',
     body=["Or copy skills/ui-journey-review into your agent's skill directory."],
     code=[{'label': 'Terminal', 'text': 'npx skills add BIAsia/ui-journey-review \\\n  --skill ui-journey-review'}])
node(id='prompt', kind='note', x=640, y=R4U, width=460, title='Ask your agent',
     code=[{'label': 'Prompt', 'text': 'Use $ui-journey-review to show the feature you just built as a user flow.\nInclude the entry point, real screenshots, branches, errors, and retries.\nKeep the review read-only and identify anything you could not verify.'}])
node(id='build', kind='note', x=1220, y=R4U, width=500, title='Build and preview',
     code=[{'label': 'Terminal', 'text': 'python3 skills/ui-journey-review/scripts/build.py \\\n  path/to/journey.json --output dist/review\npython3 -m http.server 43192 --bind localhost \\\n  --directory dist/review'}])
node(id='checks', kind='note', x=1840, y=R4U, width=480, title='Run the checks',
     code=[{'label': 'Terminal', 'text': 'cd skills/ui-journey-review/scripts\npython3 -m unittest test_build.py\nnode --test test_journey.mjs'}])
y4 = R4U + 60
hline('install', 'prompt', 520, 640, y4, 'Then')
hline('prompt', 'build', 1100, 1220, y4, 'It builds')
hline('build', 'checks', 1720, 1840, y4, 'Changing it?')
R3 = R4U  # the state row below follows the usage row

# Row 4 — every viewer state
R4 = R3 + max(h('prompt', 200), h('build', 200), h('checks', 200), h('install', 200)) + 160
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
hline('states', 'st-hover', 520, A_X, s_mid, 'Each from the opening view', into=branchA['edges'])
branchA['bounds'] = {'x': 40, 'y': A_Y - 60, 'width': A_X + 3 * G - 40, 'height': 2 * (SH + 120) + 60}

B_Y = R4 + max(h('states', 400), 2 * (SH + 120)) + 100
rowB = [('st-detail-first', 'detail-first', 'Detail at the first screen', 'Prev is disabled; the outline marks the open screen', 440),
        ('st-detail-last', 'detail-last', 'Detail at the last screen', 'Next is disabled; branch screens indent under their source', 440),
        ('st-unavailable', 'unavailable', 'Unreadable journey data', 'The viewer says so instead of a blank page; it stays light', 440),
        ('st-narrow-more', 'narrow-more', 'Narrow window', 'Collapse controls move into More', 220),
        ('st-narrow-node', 'narrow-node', 'Deep link in a narrow window', '?node= fits that screen', 220),
        ('st-narrow-detail', 'narrow-detail', 'Detail in a narrow window', 'The outline hides; Prev and Next stay', 220)]
branchB = {'id': 'layout-states', 'from': 'states', 'title': 'Detail and layout states', 'action': 'Explore detail and layouts', 'nodes': [], 'edges': []}
for i, (id, scr, title, state, w) in enumerate(rowB):
    x = A_X + (i % 3) * (G if i < 3 else 320)
    y = B_Y + (i // 3) * (SH + 120)
    branchB['nodes'].append({'id': id, 'kind': 'screen', 'screen': scr, 'x': x, 'y': y, 'width': w, 'title': title, 'state': state})
b_mid = round(mid('st-detail-first', B_Y, 348))
edge('states', 'st-detail-first', [[300, R4 + h('states', 400) + 12], [300, b_mid - 16], [316, b_mid], [A_X - 12, b_mid]], 'Each from the opening view', [440, b_mid - 22], into=branchB['edges'])
branchB['bounds'] = {'x': 40, 'y': B_Y - 60, 'width': A_X + 3 * G - 40, 'height': SH + 120 + h('st-narrow-more', 560) + 120}

width = max(n['x'] + n['width'] for n in nodes) + 80
height = R4 + h('states', 400) + 80
data = {'schemaVersion': 2, 'id': 'ui-journey-review', 'title': 'UI Journey Review',
        'subtitle': 'Show what your agent built as a user flow',
        'platform': 'desktop-web',
        'screens': existing.get('screens', {}),
        'graph': {'width': width, 'height': height, 'nodes': nodes, 'edges': edges},
        'branches': [branchA, branchB],
        'nodeAliases': {'what': 'intro', 'how-it-works': 'agent', 'use': 'install'}}
out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
print('canvas', width, height)
