"""Lay out the intro site as a real cross-platform product review (Offloop iOS + macOS Electron).

Reads verified light/dark PNG captures directly from site/assets/, computes exact dimensions
and SHA-256 digests, and writes site/journey.json. Run from the repository root:
    python3 site/layout.py site/journey.json
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

out = Path(sys.argv[1])
site_dir = out.parent
assets_dir = site_dir / 'assets'


def png_info(path: Path):
    data = path.read_bytes()
    w, h = struct.unpack('>II', data[16:24])
    return w, h, hashlib.sha256(data).hexdigest()


def make_screen(file_stem: str, title: str, platform: str, device: str, capture_note: str):
    variants = {}
    for theme in ('light', 'dark'):
        rel = f'assets/{file_stem}-{theme}.png'
        w, h, digest = png_info(site_dir / rel)
        variants[theme] = {
            'src': rel,
            'width': w,
            'height': h,
            'sha256': digest,
            'provenance': {
                'sourceRevision': 'offloop-case-study-2026-12',
                'device': device,
                'runtime': 'Chrome (headless) via DevTools protocol',
                'locale': 'en',
                'captureDate': '2026-12-13T10:51:00+08:00',
                'fixture': True,
                'theme': theme,
                'capture': capture_note,
            },
        }
    return {'title': title, 'platform': platform, 'variants': variants}


IOS_DEV = 'iPhone viewport, 390 x 844 CSS pixels at 2x'
MAC_WIDE = 'Desktop Electron window, 744 x 433 CSS pixels at 2x'
MAC_MODAL = 'Desktop Electron modal, 400 x 452 CSS pixels at 2x'
MAC_MODAL_ERR = 'Desktop Electron modal, 400 x 508 CSS pixels at 2x'

screens = {
    'ios-welcome': make_screen('ios-welcome', 'Welcome to Offloop (empty entry)', 'mobile', IOS_DEV,
        'Real Offloop iOS onboarding entry screen with synthetic fixture inputs'),
    'ios-email': make_screen('ios-email-ready', 'Welcome to Offloop (email entered)', 'mobile', IOS_DEV,
        'Real Offloop iOS onboarding screen with synthetic email entered'),
    'ios-invite-empty': make_screen('ios-invite-empty', 'Enter invite code (empty)', 'mobile', IOS_DEV,
        'Real Offloop iOS invite-code gate screen'),
    'ios-invite-filled': make_screen('ios-invite-filled', 'Enter invite code (6 characters filled)', 'mobile', IOS_DEV,
        'Real Offloop iOS invite-code gate with synthetic 6-character code'),
    'ios-expired': make_screen('ios-verify-expired', 'Verification link expired', 'mobile', IOS_DEV,
        'Real Offloop iOS expired verification-link recovery screen'),
    'ios-forgot': make_screen('ios-forgot-password', 'Reset your password', 'mobile', IOS_DEV,
        'Real Offloop iOS password recovery screen'),
    'ios-waitlist': make_screen('ios-waitlist-joined', 'Waitlist confirmation (#42)', 'mobile', IOS_DEV,
        'Real Offloop iOS waitlist confirmation screen with synthetic queue rank'),
    'mac-device': make_screen('mac-device', 'Mac permissions & local execution', 'desktop-web', MAC_WIDE,
        'Real Offloop macOS Electron permissions onboarding screen'),
    'mac-detect': make_screen('mac-detect', 'Bring your local agents (entry)', 'desktop-web', MAC_WIDE,
        'Real Offloop macOS Electron local-agent detection entry screen'),
    'mac-scanned': make_screen('mac-scanned', 'Local agents discovered (Claude Code + Codex)', 'desktop-web', MAC_WIDE,
        'Real Offloop macOS Electron Relay discovery results showing Claude Code and Codex'),
    'mac-claude': make_screen('mac-register-claude', 'Register local agent (Claude Code)', 'desktop-web', MAC_MODAL,
        'Real Offloop macOS Electron agent registration modal for Claude Code'),
    'mac-invalid': make_screen('mac-register-invalid', 'Register local agent validation error', 'desktop-web', MAC_MODAL_ERR,
        'Real Offloop macOS Electron agent registration modal showing inline handle validation error'),
    'mac-codex': make_screen('mac-register-codex', 'Register local agent (Codex, signed out)', 'desktop-web', MAC_MODAL,
        'Real Offloop macOS Electron agent registration modal for signed-out Codex'),
}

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


# Unified vertical center of all main-spine cards (aligned on image midpoints).
Y_IOS = 72
MID = 358
Y_MAC_WIDE = 161
Y_MAC_MODAL = 125

# Opening framing anchor
node(id='start', kind='text', x=60, y=MID - 52, width=220,
     title='Your agent shipped UI', state='Diffs prove it compiles, not what users see')

# Case 1 — Offloop iOS · New User (mobile, 32px device corners)
node(id='ios-welcome', kind='screen', screen='ios-welcome', x=410, y=Y_IOS, width=200,
     title='Welcome to Offloop', state='iOS entry · Google or email')
hline('start', 'ios-welcome', 280, 410, MID, '$ui-journey-review')

node(id='ios-email', kind='screen', screen='ios-email', x=730, y=Y_IOS, width=200,
     title='Email entered', state='Continue enables with valid email')
hline('ios-welcome', 'ios-email', 610, 730, MID, 'Enter email')

node(id='ios-gate', kind='decision', x=1050, y=MID - 38, width=180,
     title='Invite code\nrequired?')
hline('ios-email', 'ios-gate', 930, 1050, MID, 'Continue')

node(id='ios-invite-empty', kind='screen', screen='ios-invite-empty', x=1360, y=Y_IOS, width=200,
     title='Enter invite code', state='6-character workspace invite')
hline('ios-gate', 'ios-invite-empty', 1230, 1360, MID, 'Pending invite')

node(id='ios-invite-filled', kind='screen', screen='ios-invite-filled', x=1690, y=Y_IOS, width=200,
     title='Code ready', state='Six chars filled · Continue ready')
hline('ios-invite-empty', 'ios-invite-filled', 1560, 1690, MID, 'Enter 6 chars')

# Error + retry loop on iOS email verification
node(id='ios-expired', kind='screen', screen='ios-expired', x=1040, y=768, width=200,
     title='Link expired', state='Offers Start again or Back to sign in')
edge('ios-email', 'ios-expired', [[942, 480], [1140, 480], [1140, 756]],
     'Expired link', [1045, 458], tone='error')
edge('ios-expired', 'ios-email', [[1028, 1020], [972, 1020], [972, 540], [942, 540]],
     'Start again', [972, 840])

# Case 2 — Offloop Electron · Local Agents (desktop-web, 16px window corners)
node(id='mac-device', kind='screen', screen='mac-device', x=2050, y=Y_MAC_WIDE, width=440,
     title='Grant Mac permissions', state='macOS Electron setup · permissions & local device')
hline('ios-invite-filled', 'mac-device', 1890, 2050, MID, 'Continue on Mac')

node(id='mac-detect', kind='screen', screen='mac-detect', x=2630, y=Y_MAC_WIDE, width=440,
     title='Bring your local agents', state='Ready to probe local Relay · Dark theme exposes a contrast bug')
hline('mac-device', 'mac-detect', 2490, 2630, MID, 'Next step')

node(id='mac-scanned', kind='screen', screen='mac-scanned', x=3210, y=Y_MAC_WIDE, width=440,
     title='Local agents discovered', state='Claude Code & Codex · Dark theme exposes a real contrast bug')
hline('mac-detect', 'mac-scanned', 3070, 3210, MID, 'Detect local agents')

node(id='mac-gate', kind='decision', x=3780, y=MID - 38, width=180,
     title='Handle valid\non confirm?')
hline('mac-scanned', 'mac-gate', 3650, 3780, MID, 'Add to Offloop')

node(id='mac-claude', kind='screen', screen='mac-claude', x=4090, y=Y_MAC_MODAL, width=290,
     title='Confirm Claude Code', state='Pre-filled name, @handle, and workspace')
hline('mac-gate', 'mac-claude', 3960, 4090, MID, 'Valid draft')

node(id='mac-invalid', kind='screen', screen='mac-invalid', x=4090, y=660, width=290,
     title='Handle validation error', state='Blocks submit inline until @handle matches [a-z0-9-]')
edge('mac-gate', 'mac-invalid', [[3870, MID + 38 + 12], [3870, 913], [4078, 913]],
     'Invalid @handle', [3974, 891], tone='error')

# Closing anchor
node(id='exported', kind='text', x=4510, y=MID - 52, width=220,
     title='One static folder', state='Zero backend, zero remote requests, share anywhere')
hline('mac-claude', 'exported', 4380, 4510, MID, 'build.py')

# Branch 1 — iOS recovery & waitlist, cleanly tucked below `ios-welcome` (never overlaps `ios-expired`)
branch_ios = {
    'id': 'ios-recovery',
    'from': 'ios-welcome',
    'title': 'iOS · Recovery & waitlist',
    'action': 'Explore recovery & waitlist',
    'bounds': {'x': 370, 'y': 696, 'width': 550, 'height': 630},
    'nodes': [
        {
            'id': 'ios-forgot', 'kind': 'screen', 'screen': 'ios-forgot',
            'x': 410, 'y': 768, 'width': 200,
            'title': 'Reset password', 'state': 'Sends a reset link without exposing account status',
        },
        {
            'id': 'ios-waitlist', 'kind': 'screen', 'screen': 'ios-waitlist',
            'x': 680, 'y': 768, 'width': 200,
            'title': 'Waitlist rank (#42)', 'state': 'Shows queue position with inline Retry on failure',
        },
    ],
    'edges': [
        {
            'from': 'ios-welcome', 'to': 'ios-forgot',
            'points': [[510, 642], [510, 756]],
            'label': 'Forgot password', 'labelAt': [510, 672],
        },
    ],
}

# Branch 2 — Electron signed-out Codex flow, tucked below `mac-scanned` (255px clear of `mac-invalid` edge)
branch_mac = {
    'id': 'mac-codex',
    'from': 'mac-scanned',
    'title': 'Electron · Signed-out agent',
    'action': 'Explore Codex registration',
    'bounds': {'x': 3245, 'y': 608, 'width': 370, 'height': 528},
    'nodes': [
        {
            'id': 'mac-codex', 'kind': 'screen', 'screen': 'mac-codex',
            'x': 3285, 'y': 680, 'width': 290,
            'title': 'Add Codex (signed out)', 'state': 'Confirms identity first; vendor sign-in follows on submit',
        },
    ],
    'edges': [
        {
            'from': 'mac-scanned', 'to': 'mac-codex',
            'points': [[3430, 550], [3430, 668]],
            'label': 'Add Codex', 'labelAt': [3430, 582],
        },
    ],
}

data = {
    'schemaVersion': 2,
    'id': 'ui-journey-review',
    'title': 'UI Journey Review',
    'subtitle': 'Real product flows, not AI diffs · Offloop iOS & macOS',
    'install': 'npx skills add BIAsia/ui-journey-review',
    'repo': 'https://github.com/BIAsia/ui-journey-review',
    'platform': 'desktop-web',
    'screens': screens,
    'graph': {'width': 4810, 'height': 1406, 'nodes': nodes, 'edges': edges},
    'branches': [branch_ios, branch_mac],
    'nodeAliases': {
        'what': 'start',
        'ios': 'ios-welcome',
        'mac': 'mac-device',
        'electron': 'mac-device',
        'use': 'exported',
    },
}

out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f"Wrote {out}: {len(screens)} dual-theme screens, {len(nodes)} main nodes, {len(data['branches'])} branches ({data['graph']['width']}x{data['graph']['height']})")
