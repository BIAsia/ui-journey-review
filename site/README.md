# Intro site

The project's introduction, built as a full real-product cross-platform review (**44 unique screens · 88 verified Light/Dark Retina captures · 7 collapsible branches**) featuring:

- **Offloop Native iOS** (`Offloop.app` running on iPhone 17 Pro, iOS 27.0 Simulator — 21 states / 42 captures): Sign-in, OAuth consent, Developer sign-in & validation/401 errors, Push permission prompt, Empty / Error / Caught-up / Populated Home, Channels search, Liquid Glass Workspace & Theme sheets, Task Detail, Channel Transcript, Thread, Files, and Composer `@` mentions.
- **Offloop macOS Electron · In-Product Local Agents** (`Offloop Dev.app` with live Relay — 23 states / 46 captures): Settings → Desktop & Computers, `Mona MBP` Computer detail, Claude Code / Codex / Antigravity local agent management & live quota meters, Disconnect / Remove / Delete confirmation modals, Workspace Agents directory, Local Agent profile & editor, Direct Chat with Claude Code, Composer Run-on Device Picker & `@` mentions, `⌘K` Search, and About Desktop.

```sh
python3 skills/ui-journey-review/scripts/build.py site/journey.json --output dist/site
python3 -m http.server 43192 --bind localhost --directory dist/site
```

Open [localhost:43192](http://localhost:43192). `dist/` is not committed; build into a fresh folder before publishing.
