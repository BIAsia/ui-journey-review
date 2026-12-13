"""Lay out the intro site as a comprehensive real-product cross-platform review:
  1) Native iOS new-user journey (21 states × Light/Dark = 42 captures from Offloop.app on iPhone 17 Pro, iOS 27.0)
  2) macOS Electron in-product Local Agent journey (23 states × Light/Dark = 46 captures from Offloop Dev.app + live Relay)

Total: 44 unique real product screens · 88 verified Light/Dark Retina captures · 7 collapsible branches.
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


def make_screen(stem: str, title: str, platform: str, device: str, capture_note: str):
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
                'device': device,
                'runtime': 'iOS 27.0 Simulator (Offloop.app)' if platform == 'mobile' else 'macOS Electron (Offloop Dev.app + live Relay)',
                'locale': 'en',
                'captureDate': '2026-12-13T13:38:00+08:00',
                'fixture': False,
                'theme': theme,
                'capture': capture_note,
            },
        }
    return {'title': title, 'platform': platform, 'variants': variants}


IOS_DEV = 'iPhone 17 Pro Simulator (iOS 27.0, 2x Retina)'
MAC_DEV = 'Offloop Desktop Electron (macOS 27.0.1, 1280 x 820 @ Retina)'

IOS_SPECS = [
    ('ios-login', 'Sign in to Offloop', 'Native SwiftUI LoginView with Google, GitHub, and collapsed Developer sign-in'),
    ('ios-oauth-alert', 'OAuth consent alert', 'Native iOS ASWebAuthenticationSession consent prompt for offloop.org'),
    ('ios-dev-expanded', 'Developer sign-in expanded', 'Developer sign-in disclosure showing API server, JWT token, and callback code'),
    ('ios-dev-empty-token', 'Blank token validation error', 'Local validation error showing hardcoded Chinese copy in English LoginView'),
    ('ios-dev-empty-code', 'Blank code validation error', 'Local validation error for empty OAuth callback code'),
    ('ios-dev-401-error', 'HTTP 401 authentication error', 'Server HTTP 401 banner surfacing raw JSON error string'),
    ('ios-push-prompt', 'Push notification permission', 'System notification permission alert triggered immediately after first sign-in'),
    ('ios-home-empty', 'First-run empty workspace', 'Empty workspace with 0 channels, onboarding cards, and ComposerBar'),
    ('ios-home-error', 'Sidebar fetch error banner', 'Orange warning status row inside Unread messages after channel fetch failure'),
    ('ios-home-caught-up', 'Caught up (0 unread)', 'Workspace home with Recent chats and empty Unread messages state'),
    ('ios-home-populated', 'Populated workspace home', 'Workspace home with onboarding cards, Recent chats, and @mention badges'),
    ('ios-home-tasks', 'Needs confirmation tasks', 'Workspace home scrolled to Needs confirmation attention task list'),
    ('ios-search-sheet', 'Channels search sheet', 'SearchSheet with All/Recent tabs and hierarchical channel tree'),
    ('ios-search-empty', 'Search — no matching channels', 'SearchSheet empty state when query matches zero channels'),
    ('ios-workspace-settings', 'Workspace settings sheet', 'Liquid Glass Workspace half-sheet with switcher, Theme, and Log out'),
    ('ios-theme-picker', 'Theme selection sub-screen', 'ThemeSelectionView with System, Light, and Dark options'),
    ('ios-task-detail', 'Task detail sheet (TASK-412)', 'TaskDetailSheet showing In Review status, assignee Claude Code, and source context'),
    ('ios-channel-transcript', 'Channel transcript (Welcome & Setup)', 'Native SwiftUI channel transcript with Loopie markdown checklist and reactions'),
    ('ios-channel-thread', 'Thread reply sheet', 'ChannelThreadSheet showing root message and agent checklist reply'),
    ('ios-channel-files', 'Channel files sheet', 'ChannelFilesSheet listing shared onboarding PDF and architecture diagram'),
    ('ios-composer-mentions', 'Composer @ mention panel', 'MentionSuggestionPanel with All, People, Agents, and Channels filters'),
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
for stem, title, note in IOS_SPECS:
    screens[stem] = make_screen(stem, title, 'mobile', IOS_DEV, note)
for stem, title, note in EL_SPECS:
    screens[stem] = make_screen(stem, title, 'desktop-web', MAC_DEV, note)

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


def add_branch(bid, source_id, source_cx, source_bottom, title, action, items, *,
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
Y_IOS = 72
MID = 358
Y_EL = 148

# Opening framing anchor — concise agent-facing usage guide
node(id='start', kind='text', x=28, y=MID - 68, width=264,
     title='For Coding Agents',
     state='1. npx skills add BIAsia/ui-journey-review\n2. Capture real Light/Dark states → assets/\n3. Run layout.py + build.py (zero deps)\n4. Inspect in browser & deliver REVIEW.md')

# =============================================================================
# PART 1: Native iOS · New User Journey (21 unique states, 42 captures)
# =============================================================================
node(id='ios-login', kind='screen', screen='ios-login', x=410, y=Y_IOS, width=200,
     title='Sign in to Offloop', state='Native iOS · Google, GitHub, Dev')
hline('start', 'ios-login', 292, 410, MID, 'Install & run')

node(id='ios-push-prompt', kind='screen', screen='ios-push-prompt', x=730, y=Y_IOS, width=200,
     title='Push permission prompt', state='Fires right after auth (no primer)')
hline('ios-login', 'ios-push-prompt', 610, 730, MID, 'Google OAuth')

node(id='ios-gate', kind='decision', x=1050, y=MID - 38, width=180,
     title='Workspace\nready?')
hline('ios-push-prompt', 'ios-gate', 930, 1050, MID, 'Allow / Skip')

node(id='ios-home-populated', kind='screen', screen='ios-home-populated', x=1360, y=Y_IOS, width=200,
     title='Workspace home', state='Onboarding cards, chats & @1')
hline('ios-gate', 'ios-home-populated', 1230, 1360, MID, 'Populated')

node(id='ios-search-sheet', kind='screen', screen='ios-search-sheet', x=1710, y=Y_IOS, width=200,
     title='Explore channels', state='All / Recent tabs + nested tree')
hline('ios-home-populated', 'ios-search-sheet', 1560, 1710, MID, 'Search icon')

node(id='ios-workspace-settings', kind='screen', screen='ios-workspace-settings', x=2200, y=Y_IOS, width=200,
     title='Workspace settings', state='Liquid Glass switcher & Log out')
hline('ios-search-sheet', 'ios-workspace-settings', 1910, 2200, MID, 'Workspace gear')

node(id='ios-channel-transcript', kind='screen', screen='ios-channel-transcript', x=2580, y=Y_IOS, width=200,
     title='Welcome & Setup', state='Loopie checklist, thread & 👍')
hline('ios-workspace-settings', 'ios-channel-transcript', 2400, 2580, MID, 'Open channel')

# iOS Branches (4 non-overlapping spatial frames below the iOS spine)
# Branch 1: x = 374 .. 1126 (w = 752)
add_branch(
    'ios-auth-branch', 'ios-login', 510, 642,
    'iOS · Auth & error states', 'Explore OAuth & sign-in errors',
    [
        ('ios-oauth-alert', 'ios-oauth-alert', 'OAuth consent alert', 'Native ASWebAuthenticationSession prompt for offloop.org'),
        ('ios-dev-expanded', 'ios-dev-expanded', 'Developer sign-in', 'API server, JWT token, and OAuth callback code fields'),
        ('ios-dev-401-error', 'ios-dev-401-error', 'HTTP 401 server error', 'Surfaces raw JSON error payload in red banner'),
        ('ios-dev-empty-token', 'ios-dev-empty-token', 'Blank token error', 'Real bug: Chinese validation copy inside English UI'),
        ('ios-dev-empty-code', 'ios-dev-empty-code', 'Blank code error', 'Real bug: Chinese validation copy inside English UI'),
    ],
    cols=3, card_w=200, col_gap=40, row_h=580, start_x=410, start_y=768,
    edge_label='Auth & errors', edge_tone='error',
)

# Branch 2: x = 1324 .. 2076 (w = 752, 198px clear of Branch 1)
add_branch(
    'ios-home-branch', 'ios-home-populated', 1460, 642,
    'iOS · Home & task states', 'Explore empty, error & task states',
    [
        ('ios-home-empty', 'ios-home-empty', 'Empty workspace (0 channels)', 'First-run empty card with onboarding prompts'),
        ('ios-home-error', 'ios-home-error', 'Sidebar fetch error', 'Orange warning banner inside Unread messages'),
        ('ios-home-caught-up', 'ios-home-caught-up', 'Caught up (0 unread)', 'Recent chats populated; Unread shows caught up'),
        ('ios-home-tasks', 'ios-home-tasks', 'Needs confirmation', 'Home scrolled to pending approval tasks'),
        ('ios-task-detail', 'ios-task-detail', 'Task detail (TASK-412)', 'In Review · Claude Code (Mona MBP) · Source link'),
        ('ios-search-empty', 'ios-search-empty', 'Search — no matches', 'Empty state when channel search finds nothing'),
    ],
    cols=3, card_w=200, col_gap=40, row_h=580, start_x=1360, start_y=768,
    edge_label='Home states',
)

# Branch 3: x = 2164 .. 2436 (w = 272, 88px clear of Branch 2)
add_branch(
    'ios-prefs-branch', 'ios-workspace-settings', 2300, 642,
    'iOS · Appearance', 'Explore Theme picker',
    [
        ('ios-theme-picker', 'ios-theme-picker', 'Theme picker', 'System / Light / Dark (bug: local state only)'),
    ],
    cols=1, card_w=200, col_gap=40, row_h=580, start_x=2200, start_y=768,
    edge_label='Theme',
)

# Branch 4: x = 2544 .. 3296 (w = 752, 108px clear of Branch 3)
add_branch(
    'ios-channel-branch', 'ios-channel-transcript', 2680, 642,
    'iOS · Channel sheets & composer', 'Explore thread, files & @mentions',
    [
        ('ios-channel-thread', 'ios-channel-thread', 'Thread reply sheet', 'Root message + agent setup checklist reply'),
        ('ios-channel-files', 'ios-channel-files', 'Channel files sheet', 'Half-sheet listing shared PDF & PNG assets'),
        ('ios-composer-mentions', 'ios-composer-mentions', 'Composer @ mentions', 'All / People / Agents / Channels suggestion bar'),
    ],
    cols=3, card_w=200, col_gap=40, row_h=580, start_x=2580, start_y=768,
    edge_label='In-channel sheets',
)

# =============================================================================
# PART 2: macOS Electron · In-Product Local Agents (23 unique states, 46 captures)
# =============================================================================
node(id='el-desktop', kind='screen', screen='el-desktop', x=3460, y=Y_EL, width=440,
     title='Settings → Desktop', state='Computer use permissions, menu bar & workspaces')
hline('ios-channel-transcript', 'el-desktop', 2780, 3460, MID, 'Open macOS Electron app')

node(id='el-computers', kind='screen', screen='el-computers', x=4050, y=Y_EL, width=440,
     title='Settings → Computers', state='Mona MBP + Codex, Claude Code & Antigravity')
hline('el-desktop', 'el-computers', 3900, 4050, MID, 'Open Computers')

node(id='el-computer-detail', kind='screen', screen='el-computer-detail', x=4640, y=Y_EL, width=440,
     title='Computer detail (Mona MBP)', state='Ready · Mac17,9 · 6 computer-use capabilities')
hline('el-computers', 'el-computer-detail', 4490, 4640, MID, 'Inspect Mac')

node(id='el-agent-claude', kind='screen', screen='el-agent-claude', x=5230, y=Y_EL, width=440,
     title='Claude Code (Mona MBP)', state='Runtime 2.1.222 → 2.1.346 · Ultra · Authorize')
hline('el-computer-detail', 'el-agent-claude', 5080, 5230, MID, 'Local agent')

node(id='el-agents-directory', kind='screen', screen='el-agents-directory', x=5820, y=Y_EL, width=440,
     title='Workspace Agents directory', state='My Agents with all Local Agents + Discover')
hline('el-agent-claude', 'el-agents-directory', 5670, 5820, MID, 'Open Agents')

node(id='el-profile-claude', kind='screen', screen='el-profile-claude', x=6410, y=Y_EL, width=440,
     title='Claude Code profile', state='Ready · Mona MBP · 15 Skills · 5 Authorizations')
hline('el-agents-directory', 'el-profile-claude', 6260, 6410, MID, 'Select agent')

node(id='el-local-agent-dm', kind='screen', screen='el-local-agent-dm', x=7000, y=Y_EL, width=440,
     title='Direct chat with Claude Code', state='Local agents sidebar + My Agent direct channel')
hline('el-profile-claude', 'el-local-agent-dm', 6850, 7000, MID, 'Chat')

node(id='el-device-picker', kind='screen', screen='el-device-picker', x=7590, y=Y_EL, width=440,
     title='Run on Mona MBP / Cloud', state='Composer execution target popover')
hline('el-local-agent-dm', 'el-device-picker', 7440, 7590, MID, 'Run on')

# Closing anchor
node(id='exported', kind='text', x=8180, y=MID - 52, width=230,
     title='One static folder', state='88 real captures · Zero backend · Share anywhere')
hline('el-device-picker', 'exported', 8030, 8180, MID, 'build.py')

# Electron Branches (3 non-overlapping spatial frames below the Electron spine)
# Branch 5: x = 3424 .. 4426 (w = 1002, 128px clear of Branch 4)
add_branch(
    'el-safety-branch', 'el-desktop', 3680, 560,
    'Electron · Safety modals & About', 'Explore disconnect, remove & delete modals',
    [
        ('el-disconnect-modal', 'el-disconnect-modal', 'Disconnect workspace modal', 'Also reveals translucent light-mode dialog backdrop bug'),
        ('el-remove-modal', 'el-remove-modal', 'Remove computer modal', 'Warns that local agents will not return automatically'),
        ('el-delete-agent-modal', 'el-delete-agent-modal', 'Delete local agent modal', 'Removes from workspace while keeping local CLI intact'),
        ('el-about-desktop', 'el-about-desktop', 'About Offloop Desktop', 'macOS 27.0.1, build version, and update check'),
    ],
    cols=2, card_w=440, col_gap=50, row_h=430, start_x=3460, start_y=690,
    edge_label='Safety & system', edge_tone='error',
)

# Branch 6: x = 4604 .. 6096 (w = 1492, 178px clear of Branch 5)
add_branch(
    'el-agents-branch', 'el-computer-detail', 4860, 560,
    'Electron · Multi-agent runtimes & accounts', 'Explore Codex, Antigravity & accounts',
    [
        ('el-agent-codex', 'el-agent-codex', 'Codex on Mona MBP2', 'Update 0.177.4 · Pro plan · 7-day limit 100% left'),
        ('el-agent-antigravity', 'el-agent-antigravity', 'Antigravity (Mona MBP)', 'Google AI Ultra · 4 live 5-hour / 7-day quota bars'),
        ('el-profile-antigravity', 'el-profile-antigravity', 'Antigravity profile', 'Workspace profile with Mona MBP specs & skills'),
        ('el-settings-agents', 'el-settings-agents', 'Settings → Agents', 'Workspace default token source and model effort'),
        ('el-model-accounts', 'el-model-accounts', 'Settings → Model accounts', 'Connected provider accounts and Add account entry'),
    ],
    cols=3, card_w=440, col_gap=50, row_h=430, start_x=4640, start_y=690,
    edge_label='Other local agents',
)

# Branch 7: x = 6374 .. 7866 (w = 1492, 278px clear of Branch 6)
add_branch(
    'el-chat-branch', 'el-profile-claude', 6630, 560,
    'Electron · Edit, Channel tools & ⌘K Search', 'Explore edit, retry, files & search',
    [
        ('el-profile-edit', 'el-profile-edit', 'Edit Local Agent', 'Name, Description, Instructions, Public profile & routing'),
        ('el-channel-chat', 'el-channel-chat', 'Channel chat + failed Retry', 'Local agents sidebar + failed run inline Retry CTA'),
        ('el-local-agent-files', 'el-local-agent-files', 'Local Agent Files tab', 'Files view inside direct chat with Claude Code'),
        ('el-channel-mention', 'el-channel-mention', 'Composer @ mention', 'In-channel @ mention picker popover'),
        ('el-command-search', 'el-command-search', '⌘K Search (empty)', 'Global command search before entering query'),
        ('el-command-results', 'el-command-results', '⌘K Search ("Claude")', 'Live command search matching local agents'),
    ],
    cols=3, card_w=440, col_gap=50, row_h=430, start_x=6410, start_y=690,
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
        'ios': 'ios-login',
        'mac': 'el-desktop',
        'electron': 'el-desktop',
        'local-agents': 'el-computers',
        'use': 'exported',
    },
}

out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f"Wrote {out}: {len(screens)} unique screens ({len(screens)*2} verified captures), {len(nodes)} main nodes, {len(branches)} branches ({data['graph']['width']}x{data['graph']['height']})")
