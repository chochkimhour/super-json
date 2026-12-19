import { parseAndAnalyze } from '../lib/analyze';
import { runSearch, type SearchOutcome, type SearchState } from '../lib/search';
import type { Analysis, AnalyzeResult } from '../lib/types';

export type WorkerRequest =
  | { type: 'analyze'; id: number; text: string }
  | { type: 'search'; id: number; search: SearchState };

export type WorkerResponse =
  | { type: 'analyze'; id: number; result: AnalyzeResult }
  | { type: 'search'; id: number; outcome: SearchOutcome };

let lastData: unknown = null;
let lastAnalysis: Analysis | null = null;

// Parsing, analysis, and search run here so large files never freeze the page.
self.addEventListener('message', (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'analyze') {
    const result = parseAndAnalyze(msg.text);
    if (result.ok) {
      lastData = result.data;
      lastAnalysis = result.analysis;
    } else if (!msg.text.trim()) {
      lastData = null;
      lastAnalysis = null;
    }
    self.postMessage({ type: 'analyze', id: msg.id, result } satisfies WorkerResponse);
    return;
  }

  if (msg.type === 'search') {
    const outcome: SearchOutcome =
      lastAnalysis && msg.search.query.trim()
        ? runSearch(lastData, lastAnalysis, msg.search)
        : { hits: [], total: 0, error: null };
    self.postMessage({ type: 'search', id: msg.id, outcome } satisfies WorkerResponse);
  }
});
