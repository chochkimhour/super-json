/** App version (from package.json) and what changed in it, shown in the Guide under "What's new". */
export const APP_VERSION = __APP_VERSION__;

export interface Release {
  version: string;
  date: string;
  title: string;
  notes: string[];
}

/** Newest first. Add an entry here (and bump package.json) for each release. */
export const RELEASES: Release[] = [
  {
    version: '1.2.2',
    date: '2026-12-19',
    title: 'Reset card positions & faster startup',
    notes: [
      'Dragged a card out of place? Click the Reset card positions button in the map toolbar (or press R) to glide cards smoothly back into their tidy tree layout. The button lights up in orange whenever a card has been moved.',
      'Much faster initial load: the layout engine, code editor and dialogs now load on demand, cutting the main script size by about 75%.',
      'Search (text, fuzzy and JSONPath) now runs in a background Web Worker alongside parsing, keeping large files responsive while typing.',
      'Clicking Stop in Ask AI now cancels the in-flight Gemini request cleanly, and large numeric aggregations no longer hit call-stack limits.',
      'Added a recovery screen if an unexpected display error happens, plus automated unit tests (`npm test`).',
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-11',
    title: 'Cleaner logo',
    notes: [
      'The logo is now just the hand-drawn JSON page in orange, with no background tile. The browser tab icon matches.',
      'Bolder "Super JSON" name in the top bar, with "JSON" in the orange gradient.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-10',
    title: 'Cleaner design in orange',
    notes: [
      'JSON Atlas is now called Super JSON, with a new hand-drawn JSON page logo.',
      'New orange and teal colors: orange for selection and main actions, teal for AI. New orange logo.',
      'Editor, map and side panel now float as rounded panels with a small gap between them. Drag the gap to resize a panel.',
      'Search box in the middle of the top bar: click it or press / to search.',
      'Side panel tabs are a segmented control with a highlight that slides to the tab you pick.',
      'Map toolbar, zoom buttons, minimap, menus and notifications have a soft see-through look.',
      'Light and dark themes crossfade when you switch, and panels and dialogs open more smoothly.',
      'Arrays are now rose and true/false values gold, so they never look like a selected card. Search matches use a bright yellow highlight.',
      'New AI icon and a tidier AI panel: a simple welcome, a list of suggested questions, plain question bubbles, and a one-line privacy note.',
      'AI answers show bullet and numbered lists properly.',
      'The code editor blends into its panel in dark mode, and phone tabs no longer get cut off.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-10',
    title: 'Faster AI and a new look',
    notes: [
      'AI answers much faster: answers appear word by word as they are written, the AI keeps its "thinking" short, and it gets ready as soon as you open the AI tab.',
      'Each answer shows how long it took.',
      'A Stop button lets you cancel a slow answer.',
      'New AI icon: a sparkle linked to a map card, used everywhere AI appears.',
      'Redesigned AI panel: a clear welcome, suggestion cards, and a question box that grows as you type.',
      'Phones: Examples, guide, tour and theme are in one More menu; the AI tab no longer opens the keyboard by itself.',
      'Plain-words note on what the AI sees, folded into one line.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-10',
    title: 'First full release',
    notes: [
      'Your JSON as an interactive map: one card per object or array, lines that start at their own row.',
      'Level bands and a Levels picker (1, 2, 3 … All) so you always know how deep you are.',
      'Search text, keys and values, or run a JSONPath like $.orders[*].total.',
      'Structure tab: counts, type mix and every field, with how often it is missing.',
      'Ask AI anything about your data in plain words. It searches your full data and answers with exact numbers.',
      'Up to 10 free Gemini keys, import from a .txt file, automatic model choice.',
      'Khmer text support, dark mode, works on phones, and a single-file version that runs offline.',
      'This guide and a step-by-step tour.',
    ],
  },
];
