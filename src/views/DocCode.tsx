import { openUrl } from '@tauri-apps/plugin-opener';
import { useEffect, useState } from 'react';
import { api, pickFolder } from '../lib/ipc';
import type { CodeHit } from '../lib/types';
import { errText, t, tk } from '../lib/i18n';
import { Icon } from '../ui';

const SIDES = [
  ['fe', 'Frontend'],
  ['be', 'Backend'],
  ['other', tk('Khác')],
] as const;

/** Prompt for Claude Code / Codex: the task, then the files DeckNote found. */
export function agentPrompt(task: string, repo: string, hits: CodeHit[]): string {
  const files = hits.slice(0, 15).map((h) => `- ${h.path}${h.line ? `:${h.line}` : ''}`).join('\n');
  return t('Nhiệm vụ (từ ghi chú DeckNote):\n{task}\n\nThư mục code: {repo}\nCác file có thể liên quan:\n{files}\n\nHãy đọc các file trên, tìm nguyên nhân và đề xuất bản sửa.', {
    task: task.trim().slice(0, 2000),
    repo,
    files: files || '-',
  });
}

/**
 * "Mã nguồn": a code folder linked to the note (frontmatter `repo:`) and the files in it that match the note,
 * split into frontend / backend. Opens a file in VS Code, or copies a ready prompt for a coding agent.
 */
export default function DocCode({ repo, task, onRepo }: { repo: string | null; task: () => string; onRepo: (path: string | null) => void }) {
  const [hits, setHits] = useState<CodeHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setHits(null);
    setError(null);
    if (repo) api.codeSuggest(repo, task()).then(setHits, (e) => setError(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the folder changes, not on every keystroke
  }, [repo]);

  const link = async () => {
    const p = await pickFolder();
    if (p) onRepo(p);
  };
  const copy = async () => {
    await navigator.clipboard.writeText(agentPrompt(task(), repo!, hits ?? []));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const open = (h: CodeHit) =>
    void openUrl(`vscode://file${encodeURI(`${repo}/${h.path}`)}${h.line ? `:${h.line}` : ''}`).catch((e) => setError(errText(e)));

  return (
    <aside className="doc-side doc-code" aria-label={t('Mã nguồn liên quan')}>
      <div className="section-title">
        <h2>{t('Mã nguồn liên quan')}</h2>
        {!!hits?.length && <span className="badge">{hits.length}</span>}
      </div>
      {!repo ? (
        <div className="doc-code-empty">
          <p>{t('Gắn thư mục code của dự án để DeckNote gợi ý các file FE / BE liên quan đến ghi chú này.')}</p>
          <button type="button" className="btn-primary" onClick={() => void link()}>
            <Icon name="folder" size={14} />
            {t('Gắn thư mục code')}
          </button>
        </div>
      ) : (
        <>
          <div className="doc-code-repo" title={repo}>
            <Icon name="folder" size={14} />
            <span>{repo.split('/').pop()}</span>
            <button type="button" className="btn-link" onClick={() => void link()}>{t('Đổi')}</button>
            <button type="button" className="btn-link" onClick={() => onRepo(null)}>{t('Bỏ gắn')}</button>
          </div>
          {hits === null && !error && <p className="list-empty">{t('Đang dò mã nguồn…')}</p>}
          {hits?.length === 0 && <p className="list-empty">{t('Không thấy file nào khớp. Thêm tên màn hình, API hay module vào ghi chú rồi mở lại.')}</p>}
          {SIDES.map(([side, label]) => {
            const group = hits?.filter((h) => h.side === side) ?? [];
            return group.length ? (
              <section key={side} className="doc-code-group">
                <h3>{t(label)}</h3>
                <ul className="backlinks">
                  {group.map((h) => (
                    <li key={h.path}>
                      <button type="button" className="backlink" title={t('Mở trong VS Code')} onClick={() => open(h)}>
                        <span className="backlink-title">
                          <Icon name="file" size={14} />
                          <span>{h.path}{h.line ? `:${h.line}` : ''}</span>
                        </span>
                        {h.snippet && <code className="backlink-snippet">{h.snippet}</code>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null;
          })}
          {!!hits?.length && (
            <button type="button" className="btn-subtle" onClick={() => void copy().catch((e) => setError(errText(e)))}>
              <Icon name="edit" size={14} />
              {copied ? t('Đã chép') : t('Chép prompt cho Claude Code / Codex')}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </aside>
  );
}
