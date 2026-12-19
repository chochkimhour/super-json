# Super JSON

Version 1.2.2 (see **What's new** in the in-app guide).

Turn JSON into an interactive map. Paste or open a file, then explore it as connected cards, search any key or value, and see its structure at a glance. Gemini AI is optional: everything works without it.

## Features

**Without AI (always available, works offline)**
- **Graph view**: every object and array is a card; simple values sit inside it. Pan, zoom, collapse branches, switch left-right / top-down.
- **Structure panel**: counts, max depth, type mix, and a field index with an inferred schema. Fields that are sometimes missing show a percentage (for example `email 80%`).
- **Search**: one box at the top of the Search tab (press `/` or Ctrl+F, or click the search box in the middle of the top bar). Words search keys and values (with type filter and typo tolerance); anything starting with `$` runs as JSONPath, e.g. `$.orders[?(@.total > 20)]`. Results jump to the card and highlight the row.
- **Navigation**: click a nested row (`{3}` / `[5]`) to jump to its card, double-click a card to fold it, and use the path bar at the bottom to move back up. Editing the JSON keeps your folded branches and view.
- **Shortcuts**: `/` or `Ctrl+F` search · `Enter` / `Shift+Enter` next / previous match · `Esc` clear · `F` fit to screen · `R` reset dragged card positions.
- **Layout**: the editor, map and side panel float as rounded panels. Resize the editor or side panel by dragging the gap beside it (double-click to reset); both can be hidden. Light and dark themes, with a smooth crossfade between them.
- **Colors**: orange marks selection and main actions, teal marks AI. The logo is a hand-drawn JSON page in orange. Each JSON type has its own color everywhere: object violet, array rose, string green, number blue, boolean gold, null grey. Search matches are highlighted in yellow.
- **Details**: path (JSONPath and JSON Pointer) with copy buttons, and the JSON of any card.
- **Editor**: syntax highlighting, format / minify, and errors with line and column plus a "Go to error" button.
- Open files by button or drag-and-drop (up to 100 MB). Parsing and search run in a Web Worker so the page stays responsive.
- Works on desktop, tablet and phone: below 1024 px wide, the editor and side panel slide over the map, one at a time. On phones, Examples, the guide, the tour and the theme are in the top bar's **⋯ More** menu.
- **Guide and tour**: press `?` for a how-to guide, all shortcuts, release notes, and a step-by-step tour of the screen.

**With AI (add Gemini keys under AI in the top bar)**
- **Ask anything in plain words** in the AI tab, as a chat with follow-ups. For questions about real values ("how many orders are paid, and what is their total?") the AI plans up to 3 JSONPath searches, the app runs them on your full data in the browser and computes exact counts, totals and averages, and the AI writes the answer from those numbers. Your whole file is never sent.
- **Fast**: the answer streams in word by word, the model is asked to keep its thinking short, and the AI library loads as soon as you open the AI tab. Each answer shows how long it took; **Stop** cancels a slow one.
- **Show on map**: highlights the items an answer is based on.
- **Explain this part**: for the selected card (Details tab, or the suggestion in the AI tab).

You can add up to 10 keys, by hand or from a `.txt` file. When you have several, each request takes the next key in turn (or, if you choose "Main key first", key 1 until it hits a limit). A key that hits its free limit rests for a minute, and a key Google rejects is skipped. **Check all** tests each key with Google without using quota and shows which model will be used. The model setting defaults to **auto**, which picks the newest Flash model your keys can use, because Google retires older models over time.

Key file format: one key per line, with an optional label. Blank lines and lines starting with `#` are ignored.

```text
# my Gemini keys
AIzaSy...first
Work = AIzaSy...second
AIzaSy...third   # backup account
```

The AI only receives the schema, statistics and a small trimmed sample, never the whole file. Keys are stored in your browser's localStorage and sent only to Google. On Google's free tier, submitted content may be used to improve Google's products: turn AI off for private data.

## Getting started

Requires Node.js 20 or newer.

```powershell
npm install
npm run dev
```

Then open http://localhost:5173.

Get free Gemini keys at https://aistudio.google.com/apikey and add them under **AI** in the top bar.

## How to use

Press **?** (or the help button in the top bar) to open the built-in guide. It covers:

1. **Load your JSON**: Open a file, drop one on the page, paste into the editor, or try Examples.
2. **Read the map**: each card is an object or array; lines go from a row to the card it opens. Use **Levels 1 2 3 … All** to choose the depth.
3. **Find things**: press `/` and type text, or a path like `$.orders[*].total`.
4. **Ask AI** (optional): add a free Gemini key, then ask in plain words.

The guide also has a step-by-step **tour** of the screen, all keyboard shortcuts, and release notes. The tour is offered on the first visit.

## Releasing a new version

Bump `version` in `package.json` and add an entry at the top of `RELEASES` in `src/lib/version.ts`. Returning users see a one-time "Updated to vX" notice with a link to the notes.

## Builds

| Command | Output | Use |
|---|---|---|
| `npm test` | — | Run unit tests for parsing, search, AI agent and key helpers |
| `npm run build` | `dist/` | Host on any static server |
| `npm run build:single` | `dist-single/index.html` | One self-contained file to share or open directly |

Pages hosted inside claude.ai block calls to outside services, so the Gemini features only work in the local or self-hosted version.

## Tech stack

TypeScript, React, Vite, React Flow (`@xyflow/react`) for the graph, ELK.js for layout, CodeMirror 6 for the editor, Fuse.js and jsonpath-plus for search, Zustand for state, Tailwind CSS for styling, Geist, Geist Mono and Kantumruy Pro (for Khmer) fonts, bundled so they work offline, and `@google/genai` for the optional AI.

## Project layout

```
src/
  lib/analyze.ts        parse JSON, build the card tree, stats, field index, schema
  lib/search.ts         text, fuzzy and JSONPath search mapped to cards
  lib/layout.ts         ELK tree layout
  lib/ai.ts             Gemini prompts, context builder, key failover, friendly errors
  lib/keys.ts           key list: .txt parsing, limit of 10, rotation, per-key status
  lib/samples.ts        example data
  workers/              parsing runs off the main thread
  store.ts              app state (Zustand)
  index.css             theme colors (light and dark), panel layout, component styles and motion
  components/           TopBar, EditorPanel, GraphView, JsonNodeCard, side panels, SettingsDialog
```

## Limits for very large files

To stay fast, the graph draws at most 100 child cards per container (the rest are still searchable; jumping to one draws it) and opens about 250 cards on first load. Use Expand, Search or the field index to go deeper.

## License

MIT License — Copyright (c) 2026. See [LICENSE](./LICENSE) for full details.
