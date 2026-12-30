import { useEffect, useState, type RefObject } from 'react';
import { t } from '../lib/i18n';

interface Heading { el: HTMLElement; text: string; level: number }

const SELECTOR = '.ProseMirror :is(h1, h2, h3)';

/** Headings of the open note, read from the editor's DOM so it follows typing. */
export default function DocOutline({ host }: { host: RefObject<HTMLElement | null> }) {
  const [items, setItems] = useState<Heading[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const scroller = root.closest<HTMLElement>('.main, .modal-body') ?? document.documentElement;
    let list: Heading[] = [];
    let frame = 0;
    const spy = () => {
      const limit = scroller.getBoundingClientRect().top + 120;
      let last = 0;
      list.forEach((h, i) => { if (h.el.getBoundingClientRect().top <= limit) last = i; });
      setActive(last);
    };
    const read = () => {
      list = [...root.querySelectorAll<HTMLElement>(SELECTOR)]
        .map((el) => ({ el, text: el.textContent?.trim() ?? '', level: Number(el.tagName[1]) }))
        .filter((h) => h.text);
      setItems(list);
      spy();
    };
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    scroller.addEventListener('scroll', spy, { passive: true });
    read();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scroller.removeEventListener('scroll', spy);
    };
  }, [host]);

  return (
    <nav className="doc-outline" aria-label={t('Mục lục')}>
      <p className="doc-outline-title">{t('Mục lục')}</p>
      {!items.length && <p className="muted">{t('Thêm tiêu đề để tạo mục lục.')}</p>}
      {items.map((h, i) => (
        <button
          key={i} type="button" data-level={h.level} aria-current={i === active ? 'location' : undefined} title={h.text}
          onClick={() => { setActive(i); h.el.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); }}
        >
          {h.text}
        </button>
      ))}
    </nav>
  );
}
