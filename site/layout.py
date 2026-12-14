"""Lay out the intro site as a comprehensive real-product cross-platform review:
  1) Native iOS new-user journey (23 states × Light/Dark = 46 captures from Offloop on iPhone 17 Pro, iOS 27.0)
  2) macOS Electron in-product Local Agent journey (23 states × Light/Dark = 46 captures from Offloop Dev.app + live Relay)

Total: 46 unique product screens · 92 verified Light/Dark Retina captures · 6 collapsible branches.
Run from the repository root:
    python3 site/layout.py site/journey.json
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

out = Path(sys.argv[1])
site_dir = out.parent


def png_info(path: Path):
    data = path.read_bytes()
    w, h = struct.unpack('>II', data[16:24])
    return w, h, hashlib.sha256(data).hexdigest()


def make_ios_screen(key: str, title: str):
    variants = {}
    for theme in ('light', 'dark'):
        rel = f'assets/ios-{key}-{theme}.png'
        w, h, digest = png_info(site_dir / rel)
        variants[theme] = {
            'src': rel,
            'width': w,
            'height': h,
            'sha256': digest,
            'provenance': {
                'sourceRevision': 'offloop-ios-demo',
                'fixture': True,
                'device': 'iPhone 17 Pro (2x Retina)',
                'runtime': 'iOS 27.0',
                'theme': theme,
                'locale': 'en_US',
                'captureDate': '2026-12-13',
            },
        }
    return {
        'title': title,
        'platform': 'mobile',
        'historical': False,
        'versionLabel': 'iPhone 17 Pro · iOS 27.0 fixture',
        'variants': variants,
    }


def make_el_screen(stem: str, title: str, capture_note: str):
    variants = {}
    for theme in ('light', 'dark'):
        rel = f'assets/{stem}-{theme}.png'
        w, h, digest = png_info(site_dir / rel)
        variants[theme] = {
            'src': rel,
            'width': w,
            'height': h,
            'sha256': digest,
            'provenance': {
                'sourceRevision': 'offloop-real-captures-2026-12',
                'device': MAC_DEV,
                'runtime': 'macOS Electron (Offloop Dev.app + live Relay)',
                'locale': 'en',
                'captureDate': '2026-12-13T13:38:00+08:00',
                'fixture': False,
                'theme': theme,
                'capture': capture_note,
            },
        }
    return {'title': title, 'platform': 'desktop-web', 'variants': variants}


MAC_DEV = 'Offloop Desktop Electron (macOS 27.0.1, 1280 x 820 @ Retina)'

IOS_SPECS = [
    ('welcome', 'Welcome to Offloop'),
    ('google-inflight', 'Google sign-in in progress'),
    ('email-signin', 'Continue with Email'),
    ('email-verify', 'Check your email'),
    ('email-verify-error', 'Email verification error'),
    ('auth-error', 'Sign-in error'),
    ('captcha-error', 'Verification could not load'),
    ('waitlist-card', 'Waitlist card'),
    ('waitlist-referral', 'Invite your people'),
    ('waitlist-load-error', 'Waitlist load failed'),
    ('invite-code', 'Enter invite code'),
    ('waitlist-invite-error', 'Invalid invite code'),
    ('open-reg-error', 'Open registration failed'),
    ('onboarding-interests', 'Pick what you need to offloop'),
    ('onboarding-workspace', 'Setting up your workspace'),
    ('connector-sheet', 'Connector connected'),
    ('onboarding-setup-error', 'Workspace setup failed'),
    ('billing-activation', 'Set up your billing account'),
    ('billing-member', 'Billing setup (member)'),
    ('billing-read-error', 'Unable to check billing'),
    ('onboarding-chat', 'Loopie welcome chat'),
    ('conversations', 'Conversations'),
    ('channel-chat', 'Channel chat'),
]

EL_SPECS = [
    ('el-desktop', 'Settings → Desktop', 'Electron Desktop settings with startup, menu bar, Computer Use permissions, and workspaces'),
    ('el-disconnect-modal', 'Disconnect workspace modal', 'Confirmation modal for disconnecting a workspace from this computer'),
    ('el-computers', 'Settings → Computers', 'Computers list showing Mona MBP and discovered local agents (Codex, Claude Code, Antigravity)'),
    ('el-computer-detail', 'Computer detail (Mona MBP)', 'Device status, hardware Mac17,9, authorized agents selector, and 6 computer-use capabilities'),
    ('el-remove-modal', 'Remove computer modal', 'Destructive confirmation dialog before unlinking this Mac from all workspaces'),
    ('el-agent-claude', 'Local agent: Claude Code (Mona MBP)', 'Claude Code runtime update CTA, Ultra plan status, Reauthorize, Computer access, and Delete'),
    ('el-delete-agent-modal', 'Delete local agent modal', 'Confirmation dialog warning that local CLI stays installed while workspace agent is removed'),
    ('el-agent-codex', 'Local agent: Codex on Mona MBP2', 'Codex runtime update CTA, Pro plan, and live 7-day quota meter (100% left)'),
    ('el-agent-antigravity', 'Local agent: Antigravity (Mona MBP)', 'Antigravity runtime update CTA, Google AI Ultra, and four 5-hour/7-day quota meters'),
    ('el-settings-agents', 'Settings → Agents', 'Workspace default token source and model/reasoning effort configuration'),
    ('el-model-accounts', 'Settings → Model accounts', 'Workspace model accounts panel with Add account CTA'),
    ('el-agents-directory', 'Workspace Agents directory', 'My Agents roster listing all Local Agents alongside Workspace Agents and Discover'),
    ('el-profile-claude', 'Claude Code profile overview', 'Agent detail showing Ready · Mona MBP, Computer specs, 15 Skills, and 5 Authorizations'),
    ('el-profile-edit', 'Edit Local Agent', 'Identity, Instructions, Public profile, and Runtime & routing editor for Claude Code'),
    ('el-profile-antigravity', 'Antigravity profile overview', 'Agent detail overview for Antigravity (Mona MBP)'),
    ('el-channel-chat', 'Channel chat + failed run Retry', 'Channel workspace with Local agents sidebar and failed execution inline Retry action'),
    ('el-local-agent-dm', 'Direct chat with Claude Code', 'Direct channel with local agent Claude Code (Mona MBP) selected from sidebar'),
    ('el-local-agent-files', 'Local Agent Files tab', 'Files tab inside direct chat with Claude Code (Mona MBP)'),
    ('el-device-picker', 'Execution device picker popover', 'Composer Run on selector choosing between Mona MBP (Current) and Cloud'),
    ('el-channel-mention', 'Composer @ mention picker', 'In-channel composer @ mention popover'),
    ('el-command-search', '⌘K Command Search (empty)', 'Global command search modal before typing a query'),
    ('el-command-results', '⌘K Command Search ("Claude")', 'Global command search results matching local Claude Code agents'),
    ('el-about-desktop', 'About Offloop Desktop', 'Electron About page showing version, macOS 27.0.1, and update status'),
]

screens = {}
for key, title in IOS_SPECS:
    screens[key] = make_ios_screen(key, title)
for stem, title, note in EL_SPECS:
    screens[stem] = make_el_screen(stem, title, note)

nodes, edges, branches = [], [], []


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


def shift_points(pts, dx, dy=0):
    return [[x + dx, y + dy] for x, y in pts]


def add_ios_edge(a, b, pts, label=None, at=None, tone=None, into=edges):
    edge(
        a, b,
        shift_points(pts, DX_IOS),
        label,
        [at[0] + DX_IOS, at[1]] if at else None,
        tone=tone,
        into=into,
    )


def add_el_branch(bid, source_id, source_cx, source_bottom, title, action, items, *,
                  cols, card_w, col_gap, row_h, start_x, start_y, edge_label, edge_tone=None):
    b_nodes, b_edges = [], []
    step_x = card_w + col_gap
    for i, item in enumerate(items):
        nid, scr, ntitle, nstate = item
        bx = start_x + (i % cols) * step_x
        by = start_y + (i // cols) * row_h
        b_nodes.append({
            'id': nid, 'kind': 'screen', 'screen': scr,
            'x': bx, 'y': by, 'width': card_w,
            'title': ntitle, 'state': nstate,
        })
    first = b_nodes[0]
    fx = first['x'] + first['width'] // 2
    pts = [[source_cx, source_bottom], [source_cx, start_y - 12]] if fx == source_cx else [
        [source_cx, source_bottom], [source_cx, start_y - 38], [fx, start_y - 38], [fx, start_y - 12]
    ]
    edge(source_id, first['id'], pts, edge_label,
         [source_cx, round((source_bottom + start_y - 68) / 2)], tone=edge_tone, into=b_edges)
    rows = (len(items) + cols - 1) // cols
    used_cols = min(len(items), cols)
    pad_x, pad_top, pad_bottom = 36, 72, 36
    b_width = used_cols * card_w + (used_cols - 1) * col_gap + pad_x * 2
    b_height = rows * row_h - 48 + pad_top + pad_bottom
    branches.append({
        'id': bid, 'from': source_id, 'title': title, 'action': action,
        'bounds': {'x': start_x - pad_x, 'y': start_y - pad_top, 'width': b_width, 'height': b_height},
        'nodes': b_nodes, 'edges': b_edges,
    })


# Shared visual midline across iPhone (200x435) and Desktop Electron (440x282) main-spine cards.
MID = 366
DX_IOS = 350
Y_EL = 156

# Opening framing anchor — concise agent-facing usage guide
node(id='start', kind='text', x=28, y=MID - 68, width=264,
     title='For Coding Agents',
     state='1. npx skills add BIAsia/ui-journey-review\n2. Capture real Light/Dark states → assets/\n3. Run layout.py + build.py (zero deps)\n4. Inspect in browser & deliver REVIEW.md')

# =============================================================================
# PART 1: Native iOS · New User Journey: Landing to Chat (23 screens, 46 captures)
# =============================================================================
IOS_MAIN_NODES = [
    {'id': 'welcome', 'kind': 'screen', 'title': 'Welcome to Offloop', 'state': 'Landing · Google or Email', 'screen': 'welcome', 'x': 60, 'y': 90, 'width': 200},
    {'id': 'auth-method', 'kind': 'decision', 'title': 'Sign-in\nmethod?', 'x': 360, 'y': 328, 'width': 176},
    {'id': 'email-signin', 'kind': 'screen', 'title': 'Continue with Email', 'state': 'Email & password sheet', 'screen': 'email-signin', 'x': 650, 'y': 90, 'width': 200},
    {'id': 'email-verify', 'kind': 'screen', 'title': 'Check your email', 'state': 'New email · polling link', 'screen': 'email-verify', 'x': 980, 'y': 90, 'width': 200},
    {'id': 'admission-gate', 'kind': 'decision', 'title': 'Registration\ninvite required?', 'x': 1320, 'y': 328, 'width': 180},
    {'id': 'waitlist-card', 'kind': 'screen', 'title': 'Waitlist card', 'state': '#1,343 · Fixed light theme', 'screen': 'waitlist-card', 'x': 1650, 'y': 90, 'width': 200},
    {'id': 'invite-code', 'kind': 'screen', 'title': 'Enter invite code', 'state': '6-character invite gate', 'screen': 'invite-code', 'x': 2000, 'y': 90, 'width': 200},
    {'id': 'onboarding-gate', 'kind': 'decision', 'title': 'Onboarding\nrequired?', 'x': 2380, 'y': 328, 'width': 180},
    {'id': 'onboarding-interests', 'kind': 'screen', 'title': 'Pick interests', 'state': 'Step 1 · Selected · Continue active', 'screen': 'onboarding-interests', 'x': 2720, 'y': 90, 'width': 200},
    {'id': 'onboarding-workspace', 'kind': 'screen', 'title': 'Workspace setup', 'state': 'Step 2 · Tools & name', 'screen': 'onboarding-workspace', 'x': 3060, 'y': 90, 'width': 200},
    {'id': 'billing-gate', 'kind': 'decision', 'title': 'Billing entry\nactive?', 'x': 3400, 'y': 328, 'width': 180},
    {'id': 'onboarding-chat', 'kind': 'screen', 'title': 'Loopie welcome chat', 'state': 'Loopie direct chat · Welcome', 'screen': 'onboarding-chat', 'x': 3760, 'y': 90, 'width': 200},
    {'id': 'conversations', 'kind': 'screen', 'title': 'Conversations', 'state': 'Loopie first (D10) · Channels', 'screen': 'conversations', 'x': 2720, 'y': 780, 'width': 200},
    {'id': 'channel-chat', 'kind': 'screen', 'title': 'Channel chat', 'state': 'launch-review · Matched avatars', 'screen': 'channel-chat', 'x': 3060, 'y': 780, 'width': 200},
    {'id': 'billing-activation', 'kind': 'screen', 'title': 'Billing activation', 'state': 'Web setup · 3D card gate', 'screen': 'billing-activation', 'x': 3390, 'y': 780, 'width': 200},
]
for raw_node in IOS_MAIN_NODES:
    node(**{**raw_node, 'x': raw_node['x'] + DX_IOS})

hline('start', 'welcome', 292, 410, MID, 'Install & run')

add_ios_edge('welcome', 'auth-method', [[260, 366], [360, 366]])
add_ios_edge('auth-method', 'email-signin', [[536, 366], [650, 366]], 'Email', [593, 344])
add_ios_edge('email-signin', 'email-verify', [[850, 366], [980, 366]], 'New email', [915, 344])
add_ios_edge('email-verify', 'admission-gate', [[1180, 366], [1320, 366]], 'Verified', [1250, 344])
add_ios_edge('auth-method', 'admission-gate', [[448, 328], [448, 34], [1410, 34], [1410, 328]], 'Continue with Google · OAuth', [929, 34])
add_ios_edge('admission-gate', 'waitlist-card', [[1500, 366], [1650, 366]], 'Waitlisted', [1575, 344])
add_ios_edge('waitlist-card', 'invite-code', [[1850, 366], [2000, 366]], 'Enter invite code', [1925, 344])
add_ios_edge('admission-gate', 'invite-code', [[1410, 404], [1410, 680], [2100, 680], [2100, 592]], 'Not waitlisted', [1560, 660])
add_ios_edge('invite-code', 'onboarding-gate', [[2200, 366], [2380, 366]], 'Valid code', [2285, 344])
add_ios_edge('admission-gate', 'onboarding-gate', [[1410, 404], [1410, 745], [2290, 745], [2290, 366], [2380, 366]], 'Open / Admitted', [1580, 725])
add_ios_edge('waitlist-card', 'onboarding-gate', [[1750, 90], [1750, 34], [2470, 34], [2470, 328]], 'Admitted on poll / return', [2110, 34])
add_ios_edge('onboarding-gate', 'onboarding-interests', [[2560, 366], [2720, 366]], 'New user', [2640, 344])
add_ios_edge('onboarding-interests', 'onboarding-workspace', [[2920, 366], [3060, 366]], 'Continue', [2990, 344])
add_ios_edge('onboarding-workspace', 'billing-gate', [[3260, 366], [3400, 366]], 'Confirm', [3330, 344])
add_ios_edge('billing-gate', 'onboarding-chat', [[3580, 366], [3760, 366]], 'Active', [3670, 344])
add_ios_edge('billing-gate', 'billing-activation', [[3490, 404], [3490, 780]], 'Payment required', [3490, 620])
add_ios_edge('billing-activation', 'onboarding-chat', [[3590, 1056], [3860, 1056], [3860, 592]], "I've completed setup", [3735, 1034])
add_ios_edge('onboarding-gate', 'conversations', [[2470, 404], [2470, 1056], [2720, 1056]], 'Already onboarded', [2595, 1034])
add_ios_edge('conversations', 'channel-chat', [[2920, 1056], [3060, 1056]], 'Auto-open / Tap', [2990, 1034])

# iOS Branches (3 non-overlapping spatial frames below the iOS flow, shifted by DX_IOS)
# Branch 1: x = 370 .. 1430 (w = 1060)
branches.append({
    'id': 'auth-branch',
    'from': 'welcome',
    'title': 'Auth in-flight & errors',
    'action': 'Auth states',
    'bounds': {'x': 20 + DX_IOS, 'y': 1340, 'width': 1060, 'height': 630},
    'nodes': [
        {'id': 'google-inflight', 'kind': 'screen', 'title': 'Google in flight', 'state': 'Signing in with Google', 'screen': 'google-inflight', 'x': 60 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'auth-error', 'kind': 'screen', 'title': 'Sign-in error', 'state': 'Callback failure toast', 'screen': 'auth-error', 'x': 310 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'captcha-error', 'kind': 'screen', 'title': 'Verification error', 'state': 'Captcha load failed · Retry', 'screen': 'captcha-error', 'x': 560 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'email-verify-error', 'kind': 'screen', 'title': 'Polling error', 'state': 'Network lost · Check again', 'screen': 'email-verify-error', 'x': 810 + DX_IOS, 'y': 1430, 'width': 200},
    ],
    'edges': [
        {'from': 'welcome', 'to': 'google-inflight', 'points': shift_points([[160, 640], [160, 1430]], DX_IOS), 'label': 'Google tap', 'labelAt': [160 + DX_IOS, 1364]},
        {'from': 'welcome', 'to': 'auth-error', 'points': shift_points([[160, 640], [160, 1384], [410, 1384], [410, 1430]], DX_IOS), 'tone': 'error', 'label': 'Auth failed', 'labelAt': [310 + DX_IOS, 1364]},
        {'from': 'email-signin', 'to': 'captcha-error', 'points': shift_points([[750, 592], [750, 1384], [660, 1384], [660, 1430]], DX_IOS), 'tone': 'error', 'label': 'Captcha failed', 'labelAt': [660 + DX_IOS, 1364]},
        {'from': 'email-verify', 'to': 'email-verify-error', 'points': shift_points([[1080, 592], [1080, 1384], [910, 1384], [910, 1430]], DX_IOS), 'tone': 'error', 'label': 'Poll failed', 'labelAt': [950 + DX_IOS, 1364]},
    ],
})

# Branch 2: x = 1510 .. 2570 (w = 1060, 80px clear of Branch 1)
branches.append({
    'id': 'waitlist-branch',
    'from': 'waitlist-card',
    'title': 'Waitlist referrals & errors',
    'action': 'Waitlist states',
    'bounds': {'x': 1160 + DX_IOS, 'y': 1340, 'width': 1060, 'height': 630},
    'nodes': [
        {'id': 'open-reg-error', 'kind': 'screen', 'title': 'Open reg failed', 'state': 'Returns to Welcome + toast', 'screen': 'open-reg-error', 'x': 1200 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'waitlist-referral', 'kind': 'screen', 'title': 'Invite your people', 'state': 'Move up your waitlist', 'screen': 'waitlist-referral', 'x': 1450 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'waitlist-load-error', 'kind': 'screen', 'title': 'Waitlist load failed', 'state': 'Retry, invite code, sign out', 'screen': 'waitlist-load-error', 'x': 1700 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'waitlist-invite-error', 'kind': 'screen', 'title': 'Invalid invite code', 'state': 'Error toast · Keeps input', 'screen': 'waitlist-invite-error', 'x': 1950 + DX_IOS, 'y': 1430, 'width': 200},
    ],
    'edges': [
        {'from': 'admission-gate', 'to': 'open-reg-error', 'points': shift_points([[1410, 404], [1410, 1384], [1300, 1384], [1300, 1430]], DX_IOS), 'tone': 'error', 'label': 'Auto-admit failed', 'labelAt': [1300 + DX_IOS, 1364]},
        {'from': 'waitlist-card', 'to': 'waitlist-referral', 'points': shift_points([[1750, 640], [1750, 1384], [1550, 1384], [1550, 1430]], DX_IOS), 'label': 'Move up waitlist', 'labelAt': [1550 + DX_IOS, 1364]},
        {'from': 'waitlist-card', 'to': 'waitlist-load-error', 'points': shift_points([[1750, 640], [1750, 1384], [1800, 1384], [1800, 1430]], DX_IOS), 'tone': 'error', 'label': 'Read failed', 'labelAt': [1820 + DX_IOS, 1364]},
        {'from': 'invite-code', 'to': 'waitlist-invite-error', 'points': shift_points([[2100, 592], [2100, 1384], [2050, 1384], [2050, 1430]], DX_IOS), 'tone': 'error', 'label': 'Invalid code', 'labelAt': [2050 + DX_IOS, 1364]},
    ],
})

# Branch 3: x = 2930 .. 3990 (w = 1060, 360px clear of Branch 2)
branches.append({
    'id': 'onboarding-branch',
    'from': 'onboarding-workspace',
    'title': 'Connectors, errors & billing',
    'action': 'Setup states',
    'bounds': {'x': 2580 + DX_IOS, 'y': 1340, 'width': 1060, 'height': 630},
    'nodes': [
        {'id': 'connector-sheet', 'kind': 'screen', 'title': 'Connector connected', 'state': 'Optional Vault OAuth sheet', 'screen': 'connector-sheet', 'x': 2620 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'onboarding-setup-error', 'kind': 'screen', 'title': 'Setup failed', 'state': 'Toast · Preserves draft', 'screen': 'onboarding-setup-error', 'x': 2870 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'billing-member', 'kind': 'screen', 'title': 'Billing (member)', 'state': 'Prompt to ask admin', 'screen': 'billing-member', 'x': 3120 + DX_IOS, 'y': 1430, 'width': 200},
        {'id': 'billing-read-error', 'kind': 'screen', 'title': 'Billing check failed', 'state': 'Unable to verify · Retry', 'screen': 'billing-read-error', 'x': 3370 + DX_IOS, 'y': 1430, 'width': 200},
    ],
    'edges': [
        {'from': 'onboarding-workspace', 'to': 'connector-sheet', 'points': shift_points([[3160, 640], [3160, 710], [3325, 710], [3325, 1384], [2720, 1384], [2720, 1430]], DX_IOS), 'label': 'Connect tool', 'labelAt': [2720 + DX_IOS, 1364]},
        {'from': 'onboarding-workspace', 'to': 'onboarding-setup-error', 'points': shift_points([[3160, 640], [3160, 710], [3325, 710], [3325, 1384], [2970, 1384], [2970, 1430]], DX_IOS), 'tone': 'error', 'label': 'Confirm failed', 'labelAt': [2970 + DX_IOS, 1364]},
        {'from': 'billing-activation', 'to': 'billing-member', 'points': shift_points([[3490, 1295], [3490, 1384], [3220, 1384], [3220, 1430]], DX_IOS), 'label': 'Non-admin member', 'labelAt': [3220 + DX_IOS, 1364]},
        {'from': 'billing-activation', 'to': 'billing-read-error', 'points': shift_points([[3490, 1295], [3490, 1384], [3470, 1384], [3470, 1430]], DX_IOS), 'tone': 'error', 'label': 'Check failed', 'labelAt': [3505 + DX_IOS, 1364]},
    ],
})

# =============================================================================
# PART 2: macOS Electron · In-Product Local Agents (23 unique states, 46 captures)
# =============================================================================
node(id='el-desktop', kind='screen', screen='el-desktop', x=4560, y=Y_EL, width=440,
     title='Settings → Desktop', state='Computer use permissions, menu bar & workspaces')
hline('onboarding-chat', 'el-desktop', 4310, 4560, MID, 'Open macOS Electron app')

node(id='el-computers', kind='screen', screen='el-computers', x=5150, y=Y_EL, width=440,
     title='Settings → Computers', state='Mona MBP + Codex, Claude Code & Antigravity')
hline('el-desktop', 'el-computers', 5000, 5150, MID, 'Open Computers')

node(id='el-computer-detail', kind='screen', screen='el-computer-detail', x=5740, y=Y_EL, width=440,
     title='Computer detail (Mona MBP)', state='Ready · Mac17,9 · 6 computer-use capabilities')
hline('el-computers', 'el-computer-detail', 5590, 5740, MID, 'Inspect Mac')

node(id='el-agent-claude', kind='screen', screen='el-agent-claude', x=6330, y=Y_EL, width=440,
     title='Claude Code (Mona MBP)', state='Runtime 2.1.222 → 2.1.346 · Ultra · Authorize')
hline('el-computer-detail', 'el-agent-claude', 6180, 6330, MID, 'Local agent')

node(id='el-agents-directory', kind='screen', screen='el-agents-directory', x=6920, y=Y_EL, width=440,
     title='Workspace Agents directory', state='My Agents with all Local Agents + Discover')
hline('el-agent-claude', 'el-agents-directory', 6770, 6920, MID, 'Open Agents')

node(id='el-profile-claude', kind='screen', screen='el-profile-claude', x=7510, y=Y_EL, width=440,
     title='Claude Code profile', state='Ready · Mona MBP · 15 Skills · 5 Authorizations')
hline('el-agents-directory', 'el-profile-claude', 7360, 7510, MID, 'Select agent')

node(id='el-local-agent-dm', kind='screen', screen='el-local-agent-dm', x=8100, y=Y_EL, width=440,
     title='Direct chat with Claude Code', state='Local agents sidebar + My Agent direct channel')
hline('el-profile-claude', 'el-local-agent-dm', 7950, 8100, MID, 'Chat')

node(id='el-device-picker', kind='screen', screen='el-device-picker', x=8690, y=Y_EL, width=440,
     title='Run on Mona MBP / Cloud', state='Composer execution target popover')
hline('el-local-agent-dm', 'el-device-picker', 8540, 8690, MID, 'Run on')

# Closing anchor
node(id='exported', kind='text', x=9280, y=MID - 52, width=230,
     title='One static folder', state='92 verified captures · Zero backend · Share anywhere')
hline('el-device-picker', 'exported', 9130, 9280, MID, 'build.py')

# Electron Branches (3 non-overlapping spatial frames below the Electron spine)
# Branch 4: x = 4524 .. 5526 (w = 1002, 534px clear of Branch 3)
add_el_branch(
    'el-safety-branch', 'el-desktop', 4780, 568,
    'Electron · Safety modals & About', 'Explore disconnect, remove & delete modals',
    [
        ('el-disconnect-modal', 'el-disconnect-modal', 'Disconnect workspace modal', 'Also reveals translucent light-mode dialog backdrop bug'),
        ('el-remove-modal', 'el-remove-modal', 'Remove computer modal', 'Warns that local agents will not return automatically'),
        ('el-delete-agent-modal', 'el-delete-agent-modal', 'Delete local agent modal', 'Removes from workspace while keeping local CLI intact'),
        ('el-about-desktop', 'el-about-desktop', 'About Offloop Desktop', 'macOS 27.0.1, build version, and update check'),
    ],
    cols=2, card_w=440, col_gap=50, row_h=430, start_x=4560, start_y=698,
    edge_label='Safety & system', edge_tone='error',
)

# Branch 5: x = 5704 .. 7196 (w = 1492, 178px clear of Branch 4)
add_el_branch(
    'el-agents-branch', 'el-computer-detail', 5960, 568,
    'Electron · Multi-agent runtimes & accounts', 'Explore Codex, Antigravity & accounts',
    [
        ('el-agent-codex', 'el-agent-codex', 'Codex on Mona MBP2', 'Update 0.177.4 · Pro plan · 7-day limit 100% left'),
        ('el-agent-antigravity', 'el-agent-antigravity', 'Antigravity (Mona MBP)', 'Google AI Ultra · 4 live 5-hour / 7-day quota bars'),
        ('el-profile-antigravity', 'el-profile-antigravity', 'Antigravity profile', 'Workspace profile with Mona MBP specs & skills'),
        ('el-settings-agents', 'el-settings-agents', 'Settings → Agents', 'Workspace default token source and model effort'),
        ('el-model-accounts', 'el-model-accounts', 'Settings → Model accounts', 'Connected provider accounts and Add account entry'),
    ],
    cols=3, card_w=440, col_gap=50, row_h=430, start_x=5740, start_y=698,
    edge_label='Other local agents',
)

# Branch 6: x = 7474 .. 8966 (w = 1492, 278px clear of Branch 5)
add_el_branch(
    'el-chat-branch', 'el-profile-claude', 7730, 568,
    'Electron · Edit, Channel tools & ⌘K Search', 'Explore edit, retry, files & search',
    [
        ('el-profile-edit', 'el-profile-edit', 'Edit Local Agent', 'Name, Description, Instructions, Public profile & routing'),
        ('el-channel-chat', 'el-channel-chat', 'Channel chat + failed Retry', 'Local agents sidebar + failed run inline Retry CTA'),
        ('el-local-agent-files', 'el-local-agent-files', 'Local Agent Files tab', 'Files view inside direct chat with Claude Code'),
        ('el-channel-mention', 'el-channel-mention', 'Composer @ mention', 'In-channel @ mention picker popover'),
        ('el-command-search', 'el-command-search', '⌘K Search (empty)', 'Global command search before entering query'),
        ('el-command-results', 'el-command-results', '⌘K Search ("Claude")', 'Live command search matching local agents'),
    ],
    cols=3, card_w=440, col_gap=50, row_h=430, start_x=7510, start_y=698,
    edge_label='Edit & chat tools',
)

max_x = max(
    max(n['x'] + n['width'] for n in nodes),
    max(b['bounds']['x'] + b['bounds']['width'] for b in branches),
)
max_y = max(
    max(n['y'] + 520 for n in nodes),
    max(b['bounds']['y'] + b['bounds']['height'] for b in branches),
)

data = {
    'schemaVersion': 2,
    'id': 'ui-journey-review',
    'title': 'UI Journey Review',
    'subtitle': 'Review UI user flows on an interactive pan-and-zoom canvas.',
    'install': 'npx skills add BIAsia/ui-journey-review',
    'repo': 'https://github.com/BIAsia/ui-journey-review',
    'platform': 'desktop-web',
    'screens': screens,
    'graph': {'width': max_x + 80, 'height': max_y + 80, 'nodes': nodes, 'edges': edges},
    'branches': branches,
    'nodeAliases': {
        'what': 'start',
        'ios': 'welcome',
        'landing': 'welcome',
        'login': 'welcome',
        'waitlist': 'waitlist-card',
        'invite': 'invite-code',
        'onboarding': 'onboarding-interests',
        'billing': 'billing-activation',
        'chat': 'onboarding-chat',
        'loopie': 'onboarding-chat',
        'mac': 'el-desktop',
        'electron': 'el-desktop',
        'local-agents': 'el-computers',
        'use': 'exported',
    },
}

out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f"Wrote {out}: {len(screens)} unique screens ({len(screens)*2} verified captures), {len(nodes)} main nodes, {len(branches)} branches ({data['graph']['width']}x{data['graph']['height']})")
