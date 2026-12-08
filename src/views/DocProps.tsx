import { useEffect, useRef, useState, type ReactNode } from 'react';
import { parseRange, pillTone, STATUSES, type Prop, type PropType, type PropValue } from '../lib/props';
import { Icon } from '../ui';
import { localDay } from './DashboardView';
import { t, tk } from '../lib/i18n';

const EMOJI = '📄 📝 📋 📌 📎 📁 🗂️ 📊 📈 📅 ⏰ ✅ 🎯 🚀 💡 🔥 ⭐ 🏆 🧩 🛠️ ⚙️ 🔒 🔑 🧪 🐞 📦 🌐 💬 📞 ✉️ 👥 🙋 🧠 📚 🎓 💼 🏠 🏢 💰 🧾 🛒 🎨 🎵 🌱 ☕ 🪆 ❤️ ⚠️ ❓ 🇻🇳'.split(' ');

export const TYPES: [PropType, string, string][] = [
  ['text', tk('Văn bản'), '≡'],
  ['select', tk('Phân loại'), '⊙'],
  ['tags', 'Tags', '#'],
  ['status', tk('Trạng thái'), '◔'],
  ['date', tk('Ngày'), '▦'],
  ['range', tk('Khoảng thời gian'), '↔'],
  ['check', tk('Hộp kiểm'), '☑'],
];
export const blank = (type: PropType): PropValue => {
  const today = localDay(new Date());
  return {
    type,
    value:
      type === 'date'
        ? today
        : type === 'range'
          ? `${today}..${today}`
          : type === 'status'
            ? STATUSES[0]
            : type === 'check'
              ? 'false'
              : '',
    items: [],
  };
};

/** Closes on Escape or a press outside. */
function Popover({ onClose, label, className, children }: { onClose: () => void; label: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return <div ref={ref} role="dialog" aria-label={label} className={`popover ${className}`}>{children}</div>;
}

/** Big page icon above the title (or the "add icon" button), with an emoji picker. */
export function PageIcon({ icon, onPick }: { icon: string | null; onPick: (icon: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const pick = (v: string | null) => {
    setOpen(false);
    setCustom('');
    onPick(v);
  };
  return (
    <div className="doc-icon-wrap">
      {icon ? (
        <button className="doc-icon" aria-label={t('Đổi icon trang')} title={t('Đổi icon')} onClick={() => setOpen(true)}>{icon}</button>
      ) : (
        <button className="btn-subtle doc-add" onClick={() => setOpen(true)}>{t('☺ Thêm icon')}</button>
      )}
      {open && (
        <Popover label={t('Chọn icon')} className="icon-picker" onClose={() => setOpen(false)}>
          <div className="icon-grid">
            {EMOJI.map((e) => <button key={e} aria-label={`Icon ${e}`} aria-pressed={e === icon} onClick={() => pick(e)}>{e}</button>)}
          </div>
          <form className="icon-custom" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) pick(custom.trim()); }}>
            <input aria-label={t('Emoji khác')} placeholder={t('Dán emoji khác…')} value={custom} maxLength={12} onChange={(e) => setCustom(e.target.value)} />
            {icon && <button type="button" className="btn-subtle" onClick={() => pick(null)}>{t('Gỡ icon')}</button>}
          </form>
        </Popover>
      )}
    </div>
  );
}

/** "+ Thêm thuộc tính" with a type menu. */
export function AddProp({ onAdd }: { onAdd: (type: PropType) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="prop-add">
      <button className="btn-subtle doc-add" onClick={() => setOpen(true)}><Icon name="plus" size={14} />{t('Thêm thuộc tính')}</button>
      {open && (
        <Popover label={t('Loại thuộc tính')} className="prop-menu" onClose={() => setOpen(false)}>
          {TYPES.map(([ty, label, glyph]) => (
            <button key={ty} onClick={() => { setOpen(false); onAdd(ty); }}><span className="prop-glyph" aria-hidden>{glyph}</span>{t(label)}</button>
          ))}
        </Popover>
      )}
    </div>
  );
}

/** Text that commits on blur / Enter and reverts on Escape (or when onCommit returns false). */
function Draft({ value, label, placeholder, readOnly, onCommit }: { value: string; label: string; placeholder?: string; readOnly?: boolean; onCommit: (v: string) => boolean | void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      aria-label={label} placeholder={placeholder} value={v} spellCheck={false} readOnly={readOnly}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v) === false && setV(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        else if (e.key === 'Escape') setV(value);
      }}
    />
  );
}

function Tags({ p, onSet }: { p: Prop; onSet: (v: PropValue) => void }) {
  const [v, setV] = useState('');
  const add = () => {
    const tag = v.trim();
    setV('');
    if (tag && !p.items.includes(tag)) onSet({ ...p, items: [...p.items, tag] });
  };
  return (
    <div className="prop-tags">
      {p.items.map((tag) => (
        <span key={tag} className={`prop-tag pill-${pillTone(tag)}`}>{tag}
          <button type="button" aria-label={t('Bỏ tag {tag}', { tag })} onClick={() => onSet({ ...p, items: p.items.filter((x) => x !== tag) })}>×</button>
        </span>
      ))}
      <input
        aria-label={t('Thêm tag cho {key}', { key: p.key })} placeholder={p.items.length ? '' : t('Trống')} value={v}
        onChange={(e) => setV(e.target.value)} onBlur={add}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
          else if (e.key === 'Backspace' && !v && p.items.length) onSet({ ...p, items: p.items.slice(0, -1) });
        }}
      />
    </div>
  );
}

/** Notion-style Select cell: colored pastel pill + popover to pick existing options or create a new one. */
function SelectCell({ p, options, onSet }: { p: Prop; options: string[]; onSet: (v: PropValue) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const allOpts = [...new Set([...options, ...(p.value ? [p.value] : [])])].filter(Boolean);
  const filtered = q.trim() ? allOpts.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase())) : allOpts;
  const pick = (val: string) => {
    setOpen(false);
    setQ('');
    if (val !== p.value) onSet({ ...p, type: 'select', value: val, items: [] });
  };
  return (
    <div className="prop-select-wrap">
      <button
        type="button"
        className="prop-select-trigger"
        aria-label={t('Giá trị {key}', { key: p.key })}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {p.value ? (
          <span className={`prop-pill pill-${pillTone(p.value)}`}>{p.value}</span>
        ) : (
          <span className="prop-placeholder">{t('Trống')}</span>
        )}
      </button>
      {open && (
        <Popover label={t('Chọn {key}', { key: p.key })} className="prop-select-pop" onClose={() => { setOpen(false); setQ(''); }}>
          <input
            autoFocus
            aria-label={t('Tìm hoặc tạo {key}', { key: p.key })}
            placeholder={t('Chọn hoặc gõ mới…')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const val = q.trim();
                if (val) pick(val);
              }
            }}
          />
          <div className="prop-select-list">
            {filtered.map((o) => (
              <button key={o} type="button" className="prop-select-opt" onClick={() => pick(o)}>
                <span className={`prop-pill pill-${pillTone(o)}`}>{o}</span>
              </button>
            ))}
            {q.trim() && !allOpts.some((o) => o.toLowerCase() === q.trim().toLowerCase()) && (
              <button type="button" className="prop-select-opt prop-select-create" onClick={() => pick(q.trim())}>
                <span>{t('Tạo mới')}</span>
                <span className={`prop-pill pill-${pillTone(q.trim())}`}>{q.trim()}</span>
              </button>
            )}
            {p.value && (
              <button type="button" className="prop-select-clear" onClick={() => pick('')}>
                {t('Xoá lựa chọn')}
              </button>
            )}
          </div>
        </Popover>
      )}
    </div>
  );
}

export function Value({ p, options = [], onSet }: { p: Prop; options?: string[]; onSet: (v: PropValue) => void }) {
  const label = t('Giá trị {key}', { key: p.key });
  if (p.readonly) return <span className="prop-raw" title={t('Giá trị phức tạp: sửa ở chế độ Markdown')}>{p.value}</span>;
  switch (p.type) {
    case 'select':
      return <SelectCell p={p} options={options} onSet={onSet} />;
    case 'date':
      return <input type="date" aria-label={label} value={p.value} onChange={(e) => onSet({ ...p, value: e.target.value })} />;
    case 'range': {
      const [start, end] = parseRange(p.value);
      const update = (s: string, e: string) => {
        if (!s && !e) return onSet({ ...p, value: '' });
        const a = s || e;
        const b = e || s;
        onSet({ ...p, value: a <= b ? `${a}..${b}` : `${b}..${a}` });
      };
      return (
        <span className="prop-range">
          <input type="date" aria-label={t('{label} bắt đầu', { label })} value={start} onChange={(e) => update(e.target.value, end)} />
          <span className="prop-range-sep" aria-hidden>→</span>
          <input type="date" aria-label={t('{label} kết thúc', { label })} value={end} onChange={(e) => update(start, e.target.value)} />
        </span>
      );
    }
    case 'check':
      return <input type="checkbox" aria-label={label} checked={p.value === 'true'} onChange={(e) => onSet({ ...p, value: String(e.target.checked) })} />;
    case 'status': {
      const opts = STATUSES.includes(p.value) || !p.value ? STATUSES : [...STATUSES, p.value];
      return (
        <select aria-label={label} className={`prop-status s-${STATUSES.indexOf(p.value)}`} value={p.value} onChange={(e) => onSet({ ...p, value: e.target.value })}>
          {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    }
    case 'tags':
      return <Tags p={p} onSet={onSet} />;
    default:
      return <Draft label={label} value={p.value} placeholder={t('Trống')} onCommit={(v) => onSet({ ...p, value: v })} />;
  }
}

/** Notion-like property table under the title. */
export function PropList({ props, onSet }: { props: Prop[]; onSet: (key: string, v: PropValue | null, rename?: string) => void }) {
  const taken = new Set(props.map((p) => p.key.toLowerCase()));
  return (
    <ul className="props" aria-label={t('Thuộc tính')}>
      {props.map((p) => (
        <li key={p.key} className="prop">
          <span className="prop-name">
            <span className="prop-glyph" aria-hidden>{TYPES.find(([t]) => t === p.type)![2]}</span>
            <Draft
              label={t('Tên thuộc tính {key}', { key: p.key })} value={p.key} readOnly={p.readonly}
              onCommit={(v) => {
                const n = v.replace(/[:#]/g, '').trim();
                if (!n || taken.has(n.toLowerCase()) || /^(icon|title)$/i.test(n)) return false;
                onSet(p.key, p, n);
              }}
            />
          </span>
          <span className="prop-value"><Value p={p} onSet={(v) => onSet(p.key, v)} /></span>
          <button className="icon-btn prop-del" aria-label={t('Xoá thuộc tính {key}', { key: p.key })} title={t('Xoá thuộc tính')} onClick={() => onSet(p.key, null)}>
            <Icon name="trash" size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}
