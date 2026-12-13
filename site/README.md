# Intro site

The project's introduction, built as a real cross-platform product review featuring **Offloop iOS** (new-user onboarding, invite gate, expired-link retry, recovery & waitlist) and **Offloop macOS Electron** (permissions, Relay scan, Claude Code & Codex registration, handle validation). It lives outside `skills/` so installing the skill does not copy it.

```sh
python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site
python3 -m http.server 43192 --bind localhost --directory dist/site
```

Open [localhost:43192](http://localhost:43192). `dist/` is not committed; build into a fresh folder before publishing.

## Files

| File | Purpose |
| --- | --- |
| `journey.json` | Generated site manifest (`screens`, `graph`, `branches`, `nodeAliases`) |
| `layout.py` | Cross-platform narrative layout and SHA-256 screen indexing (`python3 site/layout.py site/journey.json`) |
| `assets/` | 26 verified light/dark Retina captures from Offloop iOS and macOS Electron |

## Narrative spine

`start` ("Your agent shipped UI") → **Offloop iOS** (`ios-welcome` → `ios-email` → `ios-gate` → `ios-invite-empty` → `ios-invite-filled`, with red error loop to `ios-expired` and collapsible `iOS · Recovery & waitlist` branch) → **Offloop macOS Electron** (`mac-device` → `mac-detect` → `mac-scanned` → `mac-gate` → `mac-claude`, with red error path to `mac-invalid` and collapsible `Electron · Signed-out agent` branch) → `exported` ("One static folder").
