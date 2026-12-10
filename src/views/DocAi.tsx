import { useRef, useState } from 'react';
import { runAi, type AiTask } from '../lib/ai';
import { errText, t } from '../lib/i18n';
import { navigate } from '../lib/store';
import { useTheme } from '../lib/theme';
import { Icon } from '../ui';

/**
 * "AI": summarize the note or write its next paragraph with the local model. The reply is a draft the user can edit,
 * then add to the end of the note or copy; nothing is written without a click.
 */
export default function DocAi({ content, onInsert }: { content: () => string; onInsert: (text: string) => void }) {
  const s = useTheme();
  const [busy, setBusy] = useState<AiTask | null>(null);
  const [out, setOut] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // ponytail: no cancel on the server; a newer run or closing just ignores the old reply

  const go = async (task: AiTask) => {
    const id = ++run.current;
    setBusy(task);
    setError(null);
    try {
      const r = await runAi(task, content());
      if (id === run.current) setOut(r);
    } catch (e) {
      if (id === run.current) setError(errText(e));
    } finally {
      if (id === run.current) setBusy(null);
    }
  };

  if (!s.aiModel)
    return (
      <aside className="doc-side doc-ai" aria-label={t('AI cục bộ')}>
        <div className="section-title"><h2>{t('AI cục bộ')}</h2></div>
        <p className="list-empty">{t('Chưa chọn model. Mở Cài đặt → AI cục bộ để kết nối Ollama hoặc LM Studio.')}</p>
        <button type="button" className="btn-subtle" onClick={() => navigate({ name: 'settings' })}><Icon name="sliders" size={14} />{t('Mở Cài đặt')}</button>
      </aside>
    );

  return (
    <aside className="doc-side doc-ai" aria-label={t('AI cục bộ')}>
      <div className="section-title">
        <h2>{t('AI cục bộ')}</h2>
        <span className="badge" title={s.aiUrl}>{s.aiModel}</span>
      </div>
      <div className="doc-ai-actions">
        <button type="button" disabled={!!busy} onClick={() => void go('summary')}>{busy === 'summary' ? t('Đang tóm tắt…') : t('Tóm tắt')}</button>
        <button type="button" disabled={!!busy} onClick={() => void go('continue')}>{busy === 'continue' ? t('Đang viết…') : t('Viết tiếp')}</button>
      </div>
      {busy && <p className="list-empty" role="status">{t('Model đang chạy trên máy bạn; lần đầu có thể mất vài chục giây.')}</p>}
      {out && (
        <>
          <textarea className="doc-ai-out" aria-label={t('Kết quả AI')} value={out} onChange={(e) => setOut(e.target.value)} rows={8} />
          <div className="doc-ai-actions">
            <button type="button" className="btn-primary" onClick={() => { onInsert(out); setOut(''); }}>{t('Thêm vào cuối ghi chú')}</button>
            <button type="button" className="btn-subtle" onClick={() => void navigator.clipboard.writeText(out).catch(() => {})}>{t('Chép')}</button>
            <button type="button" className="btn-subtle" onClick={() => setOut('')}>{t('Bỏ')}</button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
