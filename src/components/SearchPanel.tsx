import { SearchBox } from './SearchBox';
import { useStore } from '../store';
import { isPathQuery, type SearchScope } from '../lib/search';
import type { ValueType } from '../lib/types';
import { HitList, Section } from './ui';

const TYPES: (ValueType | 'any')[] = ['any', 'string', 'number', 'boolean', 'null', 'object', 'array'];
const SCOPES: { id: SearchScope; label: string }[] = [
  { id: 'both', label: 'Keys + values' },
  { id: 'keys', label: 'Keys' },
  { id: 'values', label: 'Values' },
];
const PATH_EXAMPLES: { q: string; label: string }[] = [
  { q: '$..email', label: 'Every “email”, at any depth' },
  { q: '$.orders[?(@.total > 20)]', label: 'Orders with total over 20' },
  { q: '$.customers[?(!@.email)]', label: 'Customers with no email' },
  { q: '$..[?(@.stock == 0)]', label: 'Anything with stock 0' },
];

export function SearchPanel() {
  const search = useStore((s) => s.search);
  const setSearch = useStore((s) => s.setSearch);
  const total = useStore((s) => s.hitTotal);
  const error = useStore((s) => s.hitError);
  const path = isPathQuery(search.query);
  const has = search.query.trim().length > 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <SearchBox />
        {!has && (
          <p className="text-xs leading-relaxed text-muted">
            Words search keys and values. Start with <code className="font-mono text-primary">$</code> to search by path. Press{' '}
            <span className="kbd">Enter</span> to jump between matches.
          </p>
        )}
      </div>

      {!path && (
        <Section title="Filters">
          <div className="seg w-full" role="group" aria-label="Look in">
            {SCOPES.map((s) => (
              <button key={s.id} className="flex-1" aria-pressed={search.scope === s.id} onClick={() => setSearch({ scope: s.id })}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="flex flex-1 items-center gap-2 text-[13px] text-muted" htmlFor="search-type">
              Type
              <select
                id="search-type"
                className="field flex-1"
                value={search.type}
                onChange={(e) => setSearch({ type: e.target.value as ValueType | 'any' })}
              >
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === 'any' ? 'Any type' : t}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[13px] text-ink" htmlFor="search-fuzzy" title="Also find close spellings">
              <input id="search-fuzzy" type="checkbox" checked={search.fuzzy} onChange={(e) => setSearch({ fuzzy: e.target.checked })} />
              Allow typos
            </label>
          </div>
        </Section>
      )}

      {(path || !has) && (
        <Section title="Path examples">
          <ul className="-mx-2 flex flex-col">
            {PATH_EXAMPLES.map((ex) => (
              <li key={ex.q}>
                <button
                  className="flex w-full flex-col items-start rounded-lg px-2 py-1.5 text-left hover:bg-sunken"
                  onClick={() => setSearch({ query: ex.q })}
                >
                  <code className="font-mono text-[12px] text-accent">{ex.q}</code>
                  <span className="text-[12px] text-muted">{ex.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {has && (
        <Section title={error ? 'Results' : `${total.toLocaleString()} result${total === 1 ? '' : 's'}`}>
          {error && <p className="rounded-lg bg-sunken p-2.5 text-xs text-danger">{error}</p>}
          {!error && total === 0 && (
            <p className="text-[13px] text-muted">
              Nothing matches. {path ? 'Check the path or try one of the examples.' : 'Try “Allow typos”, or search keys and values.'}
            </p>
          )}
          <HitList />
        </Section>
      )}
    </div>
  );
}
