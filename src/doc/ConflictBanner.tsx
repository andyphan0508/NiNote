import { Icon } from '../ui';
import { t } from '../lib/i18n';

export type Banner = 'changed' | 'removed';

interface Props {
  kind: Banner;
  dirty: boolean; // buffer has unsaved edits
  busy?: boolean;
  onUseDisk(): void;
  onKeepMine(): void;
  onRecreate(): void;
  onClose(): void;
}

export default function ConflictBanner({ kind, dirty, busy, onUseDisk, onKeepMine, onRecreate, onClose }: Props) {
  return (
    <div role="alert" className={`msg ${kind === 'changed' ? 'msg-warning' : 'msg-error'}`}>
      <Icon name={kind === 'changed' ? 'warning' : 'error'} />
      <div className="msg-body">
        {kind === 'changed' ? (
          <>
            <span>{t('Note đã bị thay đổi bên ngoài trong khi bạn đang sửa.')}</span>
            <div className="btn-group">
              <button type="button" disabled={busy} onClick={onUseDisk}>{t('Dùng bản trên đĩa')}</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={onKeepMine}>{t('Giữ bản của tôi')}</button>
            </div>
          </>
        ) : (
          <>
            <span>{t('Note đã bị xoá bên ngoài.')}</span>
            <div className="btn-group">
              {dirty && (
                <button type="button" className="btn-primary" disabled={busy} onClick={onRecreate}>{t('Tạo lại từ bản của tôi')}</button>
              )}
              <button type="button" disabled={busy} onClick={onClose}>{t('Đóng')}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
