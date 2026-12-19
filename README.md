# Super JSON

![Version](https://img.shields.io/badge/version-1.2.2-ea580c?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-0d9488?style=flat-square)
![React](https://img.shields.io/badge/React-19-1f5fbf?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-6a3fd0?style=flat-square)

**Turn JSON into an interactive node map with schema analysis, instant search/JSONPath, and optional Gemini AI.**

Paste JSON or open a file (up to 100 MB) to explore it as connected cards, inspect its inferred schema, search any key or value, and ask questions in plain words. Everything runs 100% in your browser — Gemini AI is completely optional.

---

## Features

### Core (Offline & Always Available)
- **Interactive Graph Map** — Every object and array is rendered as a card with primitives inside. Pan, zoom, fold branches, switch between left-to-right and top-down layouts, toggle depth bands, and reset dragged cards (`R`).
- **Structure & Schema Analysis** — Instant node/value counts, max depth, type mix, and a tree-sorted field index with inferred types and presence percentages (e.g. `email 80%`).
- **Unified Search & JSONPath** — One search box for everything: plain text searches keys/values with type filters and optional fuzzy matching; queries starting with `$` run as JSONPath (e.g. `$.orders[?(@.total > 20)]`).
- **Fast on Large Files** — Parsing, analysis, and search run off the main thread in a Web Worker, and graph layout runs in an async ELK worker.
- **Code Editor & Details** — CodeMirror 6 editor with syntax highlighting, format/minify, exact error line/column jump, plus one-click copy for JSONPath, JSON Pointer, and card JSON.
- **Polished, Responsive UI** — Resizable floating panes, smooth light/dark theme crossfade, Khmer font support (`Kantumruy Pro`), built-in guide (`?`), and interactive tour.

### Optional Gemini AI
- **Grounded Answers** — Ask questions in plain words ("how many paid orders and what is their total?"). The AI plans up to 3 JSONPath queries, the app runs them locally on your full data to compute exact counts/totals/averages, and Gemini writes the answer from those real numbers.
- **Streaming & Cancellable** — Responses stream word by word with elapsed time; **Stop** cancels in-flight requests cleanly.
- **Show on Map & Explain** — Highlight items referenced by an answer directly on the map, or explain any selected card.
- **Multi-Key Management** — Add up to 10 free Gemini keys manually or from a `.txt` file, with automatic model selection (`auto`), round-robin or fallback rotation, cooldown handling, and quota-free **Check all**.

> [!NOTE]
> **Privacy:** The AI only receives schema, statistics, and a small trimmed sample — never your full file. Keys stay in your browser's `localStorage` and are sent only to Google. On Google's free tier, submitted content may be used to improve Google's products, so turn AI off for sensitive data.

---

## Quick Start

Requires **Node.js 20+** (Node 22+ recommended for `npm test`).

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). To enable optional AI features, get free Gemini keys at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and add them under **AI** in the top bar.

<details>
<summary><strong>Gemini <code>.txt</code> key file format</strong></summary>

One key per line, with an optional label. Blank lines and `#` / `//` comments are ignored:

```text
# my Gemini keys
AIzaSy...first
Work = AIzaSy...second
AIzaSy...third   # backup account
```

</details>

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `/` or `Ctrl+F` | Focus search |
| `Enter` / `Shift+Enter` | Next / previous match |
| `F` | Fit map to screen |
| `R` | Reset dragged card positions |
| `Esc` | Clear selection / close drawer |
| `?` | Open built-in guide & release notes |

---

## Scripts & Builds

| Command | Output | Purpose |
|---|---|---|
| `npm run dev` | `localhost:5173` | Start local development server |
| `npm test` | — | Run unit tests for parsing, search, AI agent, and keys |
| `npm run typecheck` | — | Run strict TypeScript checks (`tsc --noEmit`) |
| `npm run build` | `dist/` | Production build for any static host |
| `npm run build:single` | `dist-single/index.html` | Self-contained single HTML file to share or open offline |

---

## Tech Stack

- **Core:** TypeScript, React 19, Vite 8, Zustand, Tailwind CSS 4
- **Graph & Editor:** React Flow (`@xyflow/react`), ELK.js (Web Worker), CodeMirror 6
- **Search & AI:** Fuse.js, `jsonpath-plus` (`eval: 'safe'`), `@google/genai` (lazy-loaded)
- **Fonts (bundled offline):** Geist, Geist Mono, Kantumruy Pro

## Project Layout

```text
src/
  lib/
    analyze.ts          JSON parsing, card tree, stats, field index & schema
    search.ts           Text, fuzzy, and JSONPath search mapped to cards
    layout.ts           Async ELK tree layout in a Web Worker
    ai.ts               Gemini client, model auto-selection, key failover
    agent.ts            Plan -> local JSONPath query -> grounded answer
    keys.ts             Key file parser, rotation, and per-key health
    version.ts          App version and in-app release notes
  workers/
    analyze.worker.ts   Off-main-thread parsing, analysis, and search
  components/           GraphView, EditorPanel, SidePanel, AiPanel, ErrorBoundary, etc.
  store.ts              Global Zustand state
  index.css             Light/dark theme tokens, layout, and animations
tests/
  core.test.ts          Unit tests for core library modules
```

## Limits for Very Large Files

To stay fast and smooth, the graph draws at most **100 child cards per container** (all items remain searchable; jumping to a hidden match pins and draws it) and opens about **250 cards** on initial load. Use **Levels**, **Expand**, **Search**, or the **Structure** tab to explore deeper.

---

## License

MIT License — Copyright (c) 2026 Super JSON Contributors. See [LICENSE](./LICENSE) for full details.
