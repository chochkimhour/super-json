import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useStore } from '../store';
import { isPathQuery } from '../lib/search';

/** One box for text and JSONPath search, with match counter and next/previous. Lives at the top of the Search tab. */
export function SearchBox() {
  const query = useStore((s) => s.search.query);
  const total = useStore((s) => s.hitTotal);
  const shown = useStore((s) => s.hits.length);
  const active = useStore((s) => s.activeHit);
  const error = useStore((s) => s.hitError);
  const { setSearch, gotoHit } = useStore.getState();
  const path = isPathQuery(query);
  const has = query.trim().length > 0;

  return (
    <div className="searchbox" role="search">
      <Search size={15} className="pointer-events-none shrink-0 text-muted" />
      {path && <span className="pathchip">JSONPath</span>}
      <input
        id="search-input"
        className={path ? 'font-mono' : ''}
        placeholder="Search keys, values, or $.path"
        value={query}
        autoComplete="off"
        spellCheck={false}
        aria-label="Search"
        onChange={(e) => {
          setSearch({ query: e.target.value });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            gotoHit(e.shiftKey ? active - 1 : active + 1);
          } else if (e.key === 'Escape') {
            setSearch({ query: '' });
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {has ? (
        <>
          <span className={`tabular shrink-0 text-xs ${error || total === 0 ? 'text-danger' : 'text-muted'}`} aria-live="polite">
            {error ? 'Invalid path' : total === 0 ? 'No matches' : `${active >= 0 ? active + 1 : 0}/${total > shown ? `${shown}+` : total}`}
          </span>
          <button className="sb-btn" aria-label="Previous match (Shift+Enter)" disabled={!shown} onClick={() => gotoHit(active - 1)}>
            <ChevronUp size={15} />
          </button>
          <button className="sb-btn" aria-label="Next match (Enter)" disabled={!shown} onClick={() => gotoHit(active + 1)}>
            <ChevronDown size={15} />
          </button>
          <button className="sb-btn" aria-label="Clear search (Esc)" onClick={() => setSearch({ query: '' })}>
            <X size={14} />
          </button>
        </>
      ) : (
        <span className="kbd hidden shrink-0 sm:inline-flex" title="Press / or Ctrl+F to search">
          /
        </span>
      )}
    </div>
  );
}
