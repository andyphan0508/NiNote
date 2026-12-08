import { lazy, Suspense, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { bumpDocs, flushAll, navigate } from '../lib/store';
import { Icon } from '../ui';
import { t } from '../lib/i18n';

const LazyDocView = lazy(() => import('./DocView'));

/**
 * Notion-style Center Peek modal: opens a note directly inside a Database (or Calendar)
 * without navigating away, while offering a one-click "Mở toàn trang" action.
 */
export default function DbNoteModal({
  docId,
  contextLabel,
  onClose,
}: {
  docId: number;
  contextLabel?: string;
  onClose: () => void;
}) {
  const handleClose = () => {
    void flushAll().catch(() => {}).finally(() => {
      bumpDocs();
      onClose();
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [docId]);

  return createPortal(
    <>
      <div className="modal-backdrop db-peek-backdrop" onClick={handleClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('Xem ghi chú trong bảng')}
        className="db-peek-modal"
      >
        <div className="db-peek-bar">
          <span className="db-peek-ctx">
            <Icon name="folder" size={13} />
            <span>{contextLabel || 'Database'}</span>
          </span>
          <div className="db-peek-actions">
            <button
              type="button"
              className="btn-subtle db-peek-btn"
              onClick={() => {
                void flushAll().catch(() => {}).finally(() => {
                  onClose();
                  navigate({ name: 'doc', id: docId });
                });
              }}
            >
              <Icon name="open" size={13} />
              <span>{t('Mở toàn trang')}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Đóng xem nhanh')}
              title={t('Đóng (Esc)')}
              onClick={handleClose}
            >
              <Icon name="close" size={15} />
            </button>
          </div>
        </div>
        <div className="db-peek-body">
          <Suspense fallback={<div className="db-peek-loading muted">{t('Đang mở ghi chú…')}</div>}>
            <LazyDocView route={{ name: 'doc', id: docId }} embedded />
          </Suspense>
        </div>
      </div>
    </>,
    document.body,
  );
}
