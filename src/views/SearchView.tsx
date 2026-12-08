import { useEffect, useState } from 'react';
import { api } from '../lib/ipc';
import { navigate, type Route } from '../lib/store';
import type { SearchHit } from '../lib/types';
import { Empty, Icon, PageHeader } from '../ui';

/** Split a snippet on \u0002..\u0003 into text/<mark> nodes (no innerHTML). */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/([\u0002\u0003])/);
  let on = false;
  const out: React.ReactNode[] = [];
  parts.forEach((p, i) => {
    if (p === '\u0002') on = true;
    else if (p === '\u0003') on = false;
    else if (p) out.push(on ? <mark key={i}>{p}</mark> : p);
  });
  return <>{out}</>;
}

const errMsg = (e: unknown) =>
  e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);

export default function SearchView({ route }: { route: Extract<Route, { name: 'search' }> }) {
  const [q, setQ] = useState(route.q ?? '');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  useEffect(() => setQ(route.q ?? ''), [route.q]);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      setHits([]);
      setError(null);
      setSearched(false);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      api.search(query, 50).then(
        (r) => {
          if (stale) return;
          setHits(r);
          setError(null);
          setSearched(true);
        },
        (e) => {
          if (stale) return;
          setError(errMsg(e));
          setHits([]);
        },
      );
    }, 150);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <section aria-label="Tìm kiếm" className="page page-narrow">
      <PageHeader title="Tìm kiếm" />
      <div className="search-box">
        <Icon name="search" size={18} />
        <input
          type="search"
          autoFocus
          aria-label="Tìm kiếm"
          placeholder="Tìm trong ghi chú và công việc… (gõ không dấu cũng được)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {error && <p role="alert">{error}</p>}
      {!searched && !error && !q.trim() && (
        <Empty icon="search">Gõ để tìm. Ví dụ <strong>ghi chu</strong> sẽ khớp <strong>ghi chú</strong>.</Empty>
      )}
      {searched && !error && hits.length === 0 && <Empty icon="search">Không tìm thấy kết quả.</Empty>}
      {hits.length > 0 && (
        <div className="card">
          <ul aria-live="polite" className="hits">
            {hits.map((h) => (
              <li key={`${h.kind}-${h.id}`}>
                <button
                  type="button"
                  className={`hit${h.kind === 'task' ? ' hit-task' : ''}`}
                  onClick={() => navigate(h.kind === 'doc' ? { name: 'doc', id: h.id } : { name: 'tasks' })}
                >
                  <span className="hit-icon"><Icon name={h.kind === 'doc' ? 'file' : 'tasks'} /></span>
                  <span className="hit-body">
                    <span className="hit-title">{h.kind === 'doc' ? 'Ghi chú' : 'Công việc'}: {h.title}</span>
                    <span className="hit-snippet"><Snippet text={h.snippet} /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
