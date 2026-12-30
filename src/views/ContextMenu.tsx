import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../ui';

export interface MenuItem { label: string; icon: IconName; run: () => void; danger?: boolean }
export interface MenuState { x: number; y: number; label: string; items: MenuItem[] }

/** Pointer- and keyboard-driven menu at a screen position. An item may open a follow-up menu from `run`. */
export default function ContextMenu({ x, y, label, items, onClose }: MenuState & { onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current!;
    el.style.left = `${Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8))}px`;
    el.querySelector('button')?.focus();
  }, [x, y, items]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const down = (e: MouseEvent) => !root.current?.contains(e.target as Node) && onClose();
    document.addEventListener('mousedown', down);
    return () => {
      document.removeEventListener('mousedown', down);
      if (previous?.isConnected && document.activeElement === document.body) previous.focus();
    };
  }, []);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      return onClose();
    }
    const list = [...root.current!.querySelectorAll('button')];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list[(to + list.length) % list.length]?.focus();
  };

  return createPortal(
    <div ref={root} role="menu" aria-label={label} className="ctx-menu" onKeyDown={onKey}>
      {items.map((it, i) => (
        <button key={i} role="menuitem" type="button" className={it.danger ? 'is-danger' : undefined} onClick={() => { onClose(); it.run(); }}>
          <Icon name={it.icon} size={15} />
          {it.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
