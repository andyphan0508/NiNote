import { useEffect, useState } from 'react';
import { api } from '../lib/ipc';
import { navigate, useAppState } from '../lib/store';
import type { DocCard } from '../lib/types';
import { Icon } from '../ui';
import { errText, t } from '../lib/i18n';

/** "Liên kết đến đây": notes that link to this one, with the line that links. */
export default function DocBacklinks({ docId }: { docId: number }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [cards, setCards] = useState<DocCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.docBacklinks(docId).then(setCards, (e) => setError(errText(e)));
  }, [docId, docsVersion]);

  return (
    <aside className="doc-side" aria-label={t('Liên kết đến note này')}>
      <div className="section-title">
        <h2>{t('Liên kết đến đây')}</h2>
        {!!cards?.length && <span className="badge">{cards.length}</span>}
      </div>
      <ul className="backlinks">
        {cards?.map(({ meta, snippet }) => (
          <li key={meta.id}>
            <button className="backlink" onClick={() => navigate({ name: 'doc', id: meta.id })} title={meta.path}>
              <span className="backlink-title">
                {meta.icon ? <span aria-hidden>{meta.icon}</span> : <Icon name="file" size={14} />}
                <span>{meta.title}</span>
              </span>
              {snippet && <span className="backlink-snippet">{snippet}</span>}
            </button>
          </li>
        ))}
        {cards?.length === 0 && <li className="list-empty">{t('Chưa có ghi chú nào liên kết tới đây. Gõ')} <code>[[</code> {t('trong ghi chú khác để liên kết.')}</li>}
      </ul>
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
