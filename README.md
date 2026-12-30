<p align="center">
  <img src="public/logo.png" alt="DeckNote logo" width="112" height="112" />
</p>

<h1 align="center">DeckNote</h1>

<p align="center"><strong>Local-first Markdown notes for developers. Your notes stay next to your code, on your machine.</strong></p>

<p align="center">English · <a href="README.vi.md">Tiếng Việt</a></p>

---

DeckNote is a desktop notes app. Every note is a plain `.md` file in a folder you choose: no account, no cloud, readable by any editor. The core is Rust + SQLite (FTS5), packaged with Tauri v2.

## Features

- Block editor with a raw Markdown mode, `/` commands, `[[` links and backlinks.
- Fast full-text search, including Vietnamese with or without diacritics.
- Table and board views over notes, tasks, projects, a calendar and a note graph.
- Autosave, external-change conflict detection, draft recovery, backup and restore.
- English and Vietnamese interface.

### New in 0.2.0

- Link a source folder to a note and get the frontend and backend files that match it, then copy a ready prompt for Claude Code or Codex.
- Summarize and continue notes with a model running on your computer or LAN (off by default).

## Download

Installers are on the [DeckNote website](https://andyphan0508.github.io/NiNote/) and [GitHub Releases](https://github.com/andyphan0508/NiNote/releases): `.dmg` (macOS, Apple silicon), `.exe` (Windows), `.deb` / `.rpm` (Linux).

The macOS build is not signed. If macOS refuses to open it, run `xattr -cr /Applications/DeckNote.app`.

## Build from source

You need Node.js, pnpm and a stable Rust toolchain, plus the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```bash
pnpm install
pnpm tauri dev
```

## Shortcuts

| Keys | Action |
| --- | --- |
| `⌘N` / `Ctrl+N` | New note |
| `⇧⌘N` / `Ctrl+Shift+N` | New database table |
| `⌘K` / `Ctrl+K` | Quick search |
| `⌘1` / `⌘2` / `⌘3` | Home / Tasks / Calendar |
| `⌘\` / `Ctrl+\` | Toggle sidebar |

## Support

If DeckNote helps you, you can buy the author a coffee with the [VietQR code](public/support-qr.jpg).

## License

[GNU AGPL-3.0](LICENSE). By contributing, you agree that the author may also release your contribution under a commercial license. Bug reports and feature requests are welcome.
