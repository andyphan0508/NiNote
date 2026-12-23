import { useCallback, useEffect, useState } from 'react';
import { api, isCmdError } from '../lib/ipc';
import { bumpDocs, navigate, setState, type Route } from '../lib/store';
import type { RecoveryEntry } from '../lib/types';
import { Empty, Icon, Lozenge, PageHeader } from '../ui';
import { t } from '../lib/i18n';

const errText = (e: unknown) => (isCmdError(e) ? `${e.code}: ${e.message}` : String(e));
const fmt = (ms: number) => new Date(ms).toLocaleString('vi-VN');

export default function RecoveryView(_props: { route: Extract<Route, { name: 'recovery' }> }) {
  const [list, setList] = useState<RecoveryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ id: string; text: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const l = await api.recoveryList();
      setList(l);
      setState({ recoveryCount: l.length });
    } catch (e) {
      setError(errText(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const guard = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    }
  };

  const view = (id: string) => guard(async () => setViewing({ id, text: await api.recoveryRead(id) }));

  const openAsNote = (r: RecoveryEntry) =>
    guard(async () => {
      const content = await api.recoveryRead(r.id);
      const stem = (r.docPath.split('/').pop() ?? r.docPath).replace(/\.md$/i, '');
      const doc = await api.docCreate(`Khôi phục/${stem}-${r.createdMs}.md`, content); // i18n-ignore: fixed folder for recovered copies
      bumpDocs();
      navigate({ name: 'doc', id: doc.id });
    });

  const discard = (id: string) =>
    guard(async () => {
      setConfirm(null);
      await api.recoveryDiscard(id);
      if (viewing?.id === id) setViewing(null);
      await refresh();
    });

  return (
    <section aria-labelledby="rec-h" className="page">
      <PageHeader id="rec-h" title={t('Khôi phục')} />
      <p className="muted">
        {t('Khi một note bị sửa ở hai nơi cùng lúc, DeckNote cất bản còn lại vào đây thay vì ghi đè — không mất dữ liệu.')}
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="success">{t('Không có bản khôi phục nào.')}</Empty>
        ) : (
          <ul aria-label={t('Danh sách bản khôi phục')} className="list">
            {list.map((r) => (
              <li key={r.id} className={viewing?.id === r.id ? 'is-selected' : undefined}>
                <Icon name="file" />
                <span className="cell-grow">
                  <strong>{r.docPath}</strong>
                  <small>{fmt(r.createdMs)} · {r.size} byte</small>
                </span>
                {r.kind === 'unsaved' ? <Lozenge appearance="moved">{t('chưa lưu')}</Lozenge> : <Lozenge appearance="new">{t('thay đổi bên ngoài')}</Lozenge>}
                <span className="row-actions">
                  {confirm === r.id ? (
                    <span role="alertdialog" aria-label={t('Xác nhận bỏ')} className="btn-group">
                      <span className="error">{t('Bỏ vĩnh viễn?')}</span>
                      <button className="btn-danger" onClick={() => discard(r.id)}>{t('Xác nhận bỏ')}</button>
                      <button className="btn-subtle" onClick={() => setConfirm(null)}>{t('Huỷ')}</button>
                    </span>
                  ) : (
                    <>
                      <button className="btn-subtle" onClick={() => view(r.id)}><Icon name="eye" size={14} />Xem</button>
                      <button onClick={() => openAsNote(r)}>{t('Mở thành note mới')}</button>
                      <button className="btn-subtle" onClick={() => setConfirm(r.id)}>{t('Bỏ')}</button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {viewing && (
        <section className="section">
          <div className="section-title">
            <h2>{t('Nội dung')}</h2>
            <button className="icon-btn" aria-label={t('Đóng xem trước')} onClick={() => setViewing(null)}><Icon name="close" /></button>
          </div>
          <pre aria-label={t('Nội dung bản khôi phục')}>{viewing.text}</pre>
        </section>
      )}
    </section>
  );
}
