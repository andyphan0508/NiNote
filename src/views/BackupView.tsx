import { useCallback, useEffect, useState } from 'react';
import { api, isCmdError, pickFolder } from '../lib/ipc';
import { bumpDocs, flushAll, type Route } from '../lib/store';
import type { BackupInfo, RestoreReport } from '../lib/types';
import { Empty, Icon, PageHeader } from '../ui';
import { t } from '../lib/i18n';

const errText = (e: unknown) => (isCmdError(e) ? `${e.code}: ${e.message}` : String(e));
const fmt = (ms: number) => new Date(ms).toLocaleString('vi-VN');
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(1)} MB`);

export default function BackupView(_props: { route: Extract<Route, { name: 'backups' }> }) {
  const [list, setList] = useState<BackupInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null); // backup path awaiting 2nd confirm
  const [report, setReport] = useState<RestoreReport | null>(null);

  const refresh = useCallback(async () => {
    try {
      setList(await api.backupList());
    } catch (e) {
      setError(errText(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const create = (dest: string | null) =>
    run(async () => {
      const b = await api.backupCreate(dest);
      setInfo(t('Đã tạo backup: {path}', { path: b.path }));
      await refresh();
    });

  const createToFolder = async () => {
    const dir = await pickFolder();
    if (dir) await create(dir);
  };

  const restoreFromFolder = async () => {
    const dir = await pickFolder();
    if (dir) setPending(dir);
  };

  const restore = (path: string) =>
    run(async () => {
      setPending(null);
      await flushAll();
      setReport(await api.backupRestore(path));
      bumpDocs();
      await refresh();
    });

  return (
    <section aria-labelledby="backup-h" className="page page-narrow">
      <PageHeader
        id="backup-h"
        title="Backup"
        actions={
          <div role="group" aria-label={t('Thao tác backup')} className="btn-group">
            <button disabled={busy} onClick={restoreFromFolder}>{t('Restore từ thư mục…')}</button>
            <button disabled={busy} onClick={createToFolder}>{t('Backup vào thư mục…')}</button>
            <button className="btn-primary" disabled={busy} onClick={() => create(null)}><Icon name="backup" />Backup ngay</button>
          </div>
        }
      />
      <div className="msg">
        <Icon name="info" />
        <div className="msg-body">
          <span>{t('Backup chụp lại toàn bộ file trong workspace và cơ sở dữ liệu. Restore luôn tạo một bản backup an toàn trước khi ghi đè.')}</span>
        </div>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {info && <p role="status">{info}</p>}
      {report && (
        <p role="status">
          {t('Đã khôi phục {a} tệp, {b} tệp đã chuyển vào thùng rác.', { a: report.restoredFiles, b: report.displacedFiles })}{' '}
          {t('Bản backup an toàn: {path}', { path: report.safetyBackup.path })}
        </p>
      )}
      {pending && (
        <div role="alertdialog" aria-label={t('Xác nhận restore')} className="msg msg-warning">
          <Icon name="warning" />
          <div className="msg-body">
            <p>{t('Restore từ')} <code>{pending}</code> {t('sẽ ghi đè workspace hiện tại (bản an toàn được tạo trước). Tiếp tục?')}</p>
            <div className="btn-group">
              <button className="btn-danger" disabled={busy} onClick={() => restore(pending)}>{t('Xác nhận restore')}</button>
              <button className="btn-subtle" onClick={() => setPending(null)}>{t('Huỷ')}</button>
            </div>
          </div>
        </div>
      )}
      <div className="card">
        {list.length === 0 ? (
          <Empty icon="backup">{t('Chưa có backup nào.')}</Empty>
        ) : (
          <>
            <div className="list-head" aria-hidden>
              <span className="cell-grow">{t('Thời điểm')}</span>
              <span className="w-due">{t('Số tệp')}</span>
              <span className="w-due">{t('Dung lượng')}</span>
              <span className="w-actions" />
            </div>
            <ul aria-label={t('Danh sách backup')} className="list">
              {list.map((b) => (
                <li key={b.id}>
                  <Icon name="archive" />
                  <span className="cell-grow"><span>{fmt(b.createdMs)}</span><small title={b.path}>{b.path}</small></span>
                  <span className="w-due cell-meta">{t('{n} tệp', { n: b.fileCount })}</span>
                  <span className="w-due cell-meta">{size(b.totalBytes)}</span>
                  <span className="w-actions">
                    <button disabled={busy} className="btn-subtle" onClick={() => setPending(b.path)} aria-label={`Restore ${fmt(b.createdMs)}`}>
                      Restore
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
