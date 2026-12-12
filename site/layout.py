"""Lay out the intro site as one crisp, single-spine user journey (zero note bloat).

Screens are written by site/capture.mjs and kept as they are. Run from the repository root:
    python3 site/layout.py site/journey.json [measured-heights.json]"""
import json, sys
from pathlib import Path

out = Path(sys.argv[1])
existing = json.loads(out.read_text()) if out.exists() else {}
H = json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else {
    "start": 104, "verify": 76, "rejected": 104, "canvas": 348, "detail": 348,
    "outline": 348, "exported": 104, "st-hover": 364, "st-branch": 364,
    "st-hotspot": 364, "st-failed": 364, "st-zoom-min": 364, "st-zoom-max": 364,
    "st-detail-first": 364, "st-detail-last": 364, "st-unavailable": 364,
    "st-narrow-detail": 559, "st-narrow-node": 559, "st-narrow-branch": 559,
}

def h(node_id, default):
    return H.get(node_id, default)

SCREEN_TOP = 69  # title + state + gap above the image
def mid(node_id, y, default):
    return y + SCREEN_TOP + (h(node_id, default) - SCREEN_TOP) / 2

nodes, edges = [], []
def node(**n):
    nodes.append(n)
    return n

def edge(a, b, pts, label=None, at=None, tone=None, into=edges):
    e = {'from': a, 'to': b, 'points': pts}
    if label:
        e['label'] = label
        e['labelAt'] = at
    if tone:
        e['tone'] = tone
    into.append(e)

def hline(a, b, ax, bx, y, label=None, into=edges, dy=-22):
    edge(a, b, [[ax + 12, y], [bx - 12, y]], label,
         [round((ax + bx) / 2), y + dy] if label else None, into=into)

# Single-spine horizontal narrative:
# Agent ships UI -> Verified captures? (No -> Build stops) -> Live canvas -> Full-size detail -> Branches & errors -> Static export.
Y_SCREEN = 150
MID = round(mid('canvas', Y_SCREEN, 348))

node(id='start', kind='text', x=80, y=MID - round(h('start', 104) / 2), width=240,
     title='Your agent shipped UI', state='Diffs prove it compiles, not what users see')

node(id='verify', kind='decision', x=440, y=MID - 38, width=180,
     title='Real captures,\nboth themes?')
hline('start', 'verify', 320, 440, MID, '$ui-journey-review')

node(id='rejected', kind='text', x=420, y=506, width=220,
     title='Build stops', state='Unverified claims never ship')
edge('verify', 'rejected', [[530, MID + 38 + 12], [530, 506 - 12]],
     'Mocked or missing', [530, round((MID + 38 + 506) / 2)], tone='error')

node(id='canvas', kind='screen', screen='canvas-fit', x=740, y=Y_SCREEN, width=440,
     title='One canvas, real pixels', state='Drag, flick, pinch, or press ⌘K — you are inside it')
hline('verify', 'canvas', 620, 740, MID, 'Verified')

node(id='detail', kind='screen', screen='detail-actions', x=1300, y=Y_SCREEN, width=440,
     title='Inspect full size', state='Spin the wheel on the left, or swipe down to return')
hline('canvas', 'detail', 1180, 1300, MID, 'Click any screen')

node(id='outline', kind='screen', screen='outline-fit', x=1860, y=Y_SCREEN, width=440,
     title='Every path, including failure', state='Branches stay collapsed until you care')
hline('detail', 'outline', 1740, 1860, MID, 'Branches & errors')

node(id='exported', kind='text', x=2420, y=MID - round(h('exported', 104) / 2), width=240,
     title='One static folder', state='Zero backend, zero packages, share anywhere')
hline('outline', 'exported', 2300, 2420, MID, 'build.py')

# Branch 1 — canvas & failure states, hanging directly below `canvas`.
G = 520
SH = h('st-branch', 364)
A_X, A_Y = 740, 710
rowA = [
    ('st-hover', 'screen-hover', 'Pointer over a screenshot', 'Frame lifts subtly; click morphs into detail'),
    ('st-branch', 'branch-expanded', 'Branch expanded', 'Opens in a canvas frame with inline Collapse'),
    ('st-hotspot', 'hotspot-hover', 'Hotspot on a screenshot', 'Outlined on hover; expands its branch in place'),
    ('st-failed', 'screen-failed', 'Screenshot failed to load', 'Click to retry in place without reloading'),
    ('st-zoom-min', 'zoom-min', 'Zoomed out to 5%', 'Zoom out disables cleanly at the floor'),
    ('st-zoom-max', 'zoom-max', 'Zoomed in to 400%', 'Inspect tiny UI details at 4× scale'),
]
branchA = {'id': 'canvas-states', 'from': 'canvas', 'title': 'Canvas states',
           'action': 'Explore canvas & failure states', 'nodes': [], 'edges': []}
for i, (nid, scr, title, state) in enumerate(rowA):
    branchA['nodes'].append({
        'id': nid, 'kind': 'screen', 'screen': scr,
        'x': A_X + (i % 3) * G, 'y': A_Y + (i // 3) * (SH + 110),
        'width': 440, 'title': title, 'state': state,
    })
edge('canvas', 'st-hover', [[960, Y_SCREEN + h('canvas', 348) + 56], [960, A_Y - 12]],
     'Canvas states', [960, round((Y_SCREEN + h('canvas', 348) + 56 + A_Y - 64) / 2)], into=branchA['edges'])
branchA['bounds'] = {'x': A_X - 40, 'y': A_Y - 76, 'width': 2 * G + 440 + 80, 'height': 2 * SH + 110 + 116}

# Branch 2 — detail & narrow-window states, placed below Branch 1 so both can stay open without overlap.
B_X = 1300
B_Y = A_Y + 2 * SH + 250
rowB = [
    ('st-detail-first', 'detail-first', 'Detail at the first screen', 'Prev disables; the rotary wheel centres the active node', 440),
    ('st-detail-last', 'detail-last', 'Detail at the last screen', 'Next disables; branch screens indent under their source', 440),
    ('st-unavailable', 'unavailable', 'Unreadable journey data', 'Fails clearly instead of rendering a blank page', 440),
    ('st-narrow-detail', 'narrow-detail', 'Detail on mobile', 'Wheel hides; Prev, Next, and swipe-down stay live', 220),
    ('st-narrow-node', 'narrow-node', 'Deep link on mobile', '?node= fits the linked screen cleanly', 220),
    ('st-narrow-branch', 'narrow-branch', 'Branch on mobile', 'Branch frame and inline Collapse stay on the canvas', 220),
]
branchB = {'id': 'layout-states', 'from': 'detail', 'title': 'Detail & mobile states',
           'action': 'Explore detail & mobile', 'nodes': [], 'edges': []}
for i, (nid, scr, title, state, w) in enumerate(rowB):
    x = B_X + (i % 3) * (G if i < 3 else 320)
    y = B_Y + (i // 3) * (SH + 110)
    branchB['nodes'].append({
        'id': nid, 'kind': 'screen', 'screen': scr,
        'x': x, 'y': y, 'width': w, 'title': title, 'state': state,
    })
edge('detail', 'st-detail-first', [[1520, Y_SCREEN + h('detail', 348) + 56], [1520, B_Y - 12]],
     'Detail & mobile', [1520, round((Y_SCREEN + h('detail', 348) + 56 + B_Y - 64) / 2)], into=branchB['edges'])
branchB['bounds'] = {'x': B_X - 40, 'y': B_Y - 76, 'width': 2 * G + 440 + 80,
                     'height': SH + 110 + h('st-narrow-branch', 559) + 116}

width = max(n['x'] + n['width'] for n in nodes) + 80
height = max(n['y'] + h(n['id'], 120) for n in nodes) + 80
data = {
    'schemaVersion': 2,
    'id': 'ui-journey-review',
    'title': 'UI Journey Review',
    'subtitle': 'Stop reviewing AI diffs. Review the real flow.',
    'install': 'npx skills add BIAsia/ui-journey-review --skill ui-journey-review',
    'repo': 'https://github.com/BIAsia/ui-journey-review',
    'platform': 'desktop-web',
    'screens': existing.get('screens', {}),
    'graph': {'width': width, 'height': height, 'nodes': nodes, 'edges': edges},
    'branches': [branchA, branchB],
    'nodeAliases': {'what': 'start', 'how-it-works': 'verify', 'use': 'exported', 'states': 'canvas'},
}
out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
print('canvas', width, height)
