import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/ipc';
import { navigate, useAppState, type Route } from '../lib/store';
import type { Collection, DocMeta } from '../lib/types';
import { Empty, Icon, PageHeader } from '../ui';
import { errText, t } from '../lib/i18n';

export default function CollectionsView({ route }: { route: Extract<Route, { name: 'collections' }> }) {
  const docsVersion = useAppState((s) => s.docsVersion);
  const [cols, setCols] = useState<Collection[]>([]);
  const [allDocs, setAllDocs] = useState<DocMeta[]>([]);
  const [docs, setDocs] = useState<DocMeta[]>([]);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [addId, setAddId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const sel = route.id;
  const fail = (e: unknown) => setError(errText(e));

  const reload = useCallback(async () => {
    try {
      setCols(await api.collectionList());
      setDocs(sel != null ? await api.collectionDocs(sel) : []);
    } catch (e) {
      setError(errText(e));
    }
  }, [sel]);
  useEffect(() => {
    void reload();
  }, [reload, docsVersion]);
  useEffect(() => {
    api.docList().then(setAllDocs, fail);
  }, [docsVersion]);

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api.collectionCreate(name);
      setName('');
    });
  };
  const rename = async (e: FormEvent) => {
    e.preventDefault();
    if (renaming && (await run(() => api.collectionRename(renaming.id, renaming.name)))) setRenaming(null);
  };
  const remove = async (id: number) => {
    if (await run(() => api.collectionDelete(id))) {
      setDeleting(null);
      if (id === sel) navigate({ name: 'collections' });
    }
  };
  const addDoc = (e: FormEvent) => {
    e.preventDefault();
    if (sel == null || !addId) return;
    void run(async () => {
      await api.collectionAddDoc(sel, Number(addId));
      setAddId('');
    });
  };
  const addable = allDocs.filter((d) => !docs.some((x) => x.id === d.id));
  const current = cols.find((c) => c.id === sel);

  return (
    <section aria-label={t('Bộ sưu tập')} className="page">
      <PageHeader title={t('Bộ sưu tập')} />
      {error && <p role="alert">{error}</p>}
      <div className="split">
        <div className="card card-pad">
          <form className="inline-form" onSubmit={add}>
            <input aria-label={t('Tên bộ sưu tập mới')} placeholder={t('Bộ sưu tập mới…')} value={name} onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn-primary">{t('Tạo')}</button>
          </form>
          <ul className="list">
            {cols.map((c) => (
              <li key={c.id} className={c.id === sel ? 'is-selected' : undefined}>
                {renaming?.id === c.id ? (
                  <form className="inline-form" style={{ flex: 1 }} onSubmit={rename} aria-label={t('Đổi tên bộ sưu tập')}>
                    <input aria-label={t('Tên mới')} autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} />
                    <button type="submit" className="btn-primary">{t('Lưu')}</button>
                    <button type="button" className="btn-subtle" onClick={() => setRenaming(null)}>{t('Huỷ')}</button>
                  </form>
                ) : deleting === c.id ? (
                  <div className="btn-group">
                    <button type="button" className="btn-danger" onClick={() => void remove(c.id)}>{t('Xác nhận xoá {name}', { name: c.name })}</button>
                    <button type="button" className="btn-subtle" onClick={() => setDeleting(null)}>{t('Huỷ')}</button>
                  </div>
                ) : (
                  <>
                    <Icon name="collection" />
                    <span className="cell-grow">
                      <button type="button" className="row-title" aria-current={c.id === sel} onClick={() => navigate({ name: 'collections', id: c.id })}>
                        {c.name} ({c.docCount})
                      </button>
                    </span>
                    <span className="row-actions">
                      <button type="button" className="icon-btn" aria-label={t('Đổi tên {name}', { name: c.name })} title={t('Đổi tên')} onClick={() => setRenaming({ id: c.id, name: c.name })}><Icon name="edit" size={14} /></button>
                      <button type="button" className="icon-btn danger" aria-label={t('Xoá {name}', { name: c.name })} title={t('Xoá')} onClick={() => setDeleting(c.id)}><Icon name="trash" size={14} /></button>
                    </span>
                  </>
                )}
              </li>
            ))}
            {cols.length === 0 && <li className="list-empty">{t('Chưa có bộ sưu tập.')}</li>}
          </ul>
        </div>

        {current ? (
          <div className="card card-pad">
            <h2>{current.name}</h2>
            <ul className="list">
              {docs.map((d) => (
                <li key={d.id}>
                  <Icon name="file" />
                  <span className="cell-grow">
                    <button type="button" className="row-title" onClick={() => navigate({ name: 'doc', id: d.id })}>{d.title}</button>
                    <small>{d.path}</small>
                  </span>
                  <button type="button" className="btn-subtle" aria-label={t('Bỏ {name}', { name: d.title })} onClick={() => void run(() => api.collectionRemoveDoc(current.id, d.id))}>{t('Bỏ')}</button>
                </li>
              ))}
              {docs.length === 0 && <li className="list-empty">{t('Chưa có note nào.')}</li>}
            </ul>
            <form className="inline-form" onSubmit={addDoc}>
              <select aria-label={t('Chọn note để thêm')} value={addId} onChange={(e) => setAddId(e.target.value)}>
                <option value="">{t('Chọn note…')}</option>
                {addable.map((d) => (
                  <option key={d.id} value={d.id}>{d.title}</option>
                ))}
              </select>
              <button type="submit">{t('Thêm note')}</button>
            </form>
          </div>
        ) : (
          <div className="card"><Empty icon="collection">{t('Chọn một bộ sưu tập để xem các note trong đó.')}</Empty></div>
        )}
      </div>
    </section>
  );
}
