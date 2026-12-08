import { Extension, type Editor } from '@tiptap/core';
import { BubbleMenu } from '@tiptap/extension-bubble-menu';
import { DragHandle } from '@tiptap/extension-drag-handle';
import { hasImages, pickImages } from './images';
import { TextSelection } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import Suggestion from '@tiptap/suggestion';
import { BLOCKS, filterBlocks, type BlockDef } from './blocks';
import { setTextStyle } from './extensions';
import { COLOR_LABEL, FONT_LABEL, FONTS, PALETTE, SIZE_LABEL, SIZES, type PaletteColor } from './palette';
import { t, tk } from '../../lib/i18n';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
};
/** keep editor selection/focus when pressing UI buttons */
const keepFocus = (e: HTMLElement) => e.addEventListener('mousedown', (ev) => ev.preventDefault());

// --- suggestion list menus (slash menu, note-link picker) -------------------------------------------

/** Clamp a fixed-positioned floating menu inside the viewport so it never clips off-screen. */
const clampFixed = (box: HTMLElement, x: number, y: number, anchorTop?: number) => {
  const pad = 8;
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  const bw = box.offsetWidth || 240;
  const bh = box.offsetHeight || 220;
  const left = Math.max(pad, Math.min(x, vw - bw - pad));
  let top = y;
  if (top + bh > vh - pad) {
    top = anchorTop !== undefined ? Math.max(pad, anchorTop - bh - 4) : Math.max(pad, vh - bh - pad);
  }
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
};

type MenuProps<T> = { items: T[]; command: (t: T) => void; clientRect?: (() => DOMRect | null) | null };
/** Floating keyboard-driven list for a TipTap Suggestion: `row` gives [label, hint, data-id] per item. */
export function listMenu<T>(row: (t: T) => [string, string, string], empty: string, cls = '') {
  return () => {
    let box: HTMLElement | null = null;
    let sel = 0;
    let cur: MenuProps<T> | null = null;
    const paint = () => {
      if (!box || !cur) return;
      box.replaceChildren();
      if (!cur.items.length) box.append(el('div', 'np-menu-empty', empty));
      cur.items.forEach((t, i) => {
        const [label, hint, id] = row(t);
        const b = el('button', 'np-menu-item' + (i === sel ? ' is-active' : ''));
        b.type = 'button';
        b.dataset.block = id;
        b.append(el('span', 'np-menu-label', label), el('span', 'np-menu-hint', hint));
        keepFocus(b);
        b.addEventListener('click', () => cur?.command(t));
        box!.append(b);
        if (i === sel) b.scrollIntoView?.({ block: 'nearest' });
      });
      const r = cur.clientRect?.();
      if (r) clampFixed(box, r.left, r.bottom + 6, r.top);
    };
    const set = (p: MenuProps<T> | null) => {
      cur = p;
      if (sel >= (p?.items.length ?? 0)) sel = 0;
      paint();
    };
    return {
      onStart: (p: MenuProps<T>) => {
        box = el('div', `np-menu ${cls}`);
        box.setAttribute('role', 'listbox');
        document.body.append(box);
        sel = 0;
        set(p);
      },
      onUpdate: (p: MenuProps<T>) => set(p),
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (!cur) return false;
        const n = cur.items.length;
        if (event.key === 'ArrowDown') sel = n ? (sel + 1) % n : 0;
        else if (event.key === 'ArrowUp') sel = n ? (sel + n - 1) % n : 0;
        else if (event.key === 'Enter' || event.key === 'Tab') {
          if (n) cur.command(cur.items[sel]);
          return true;
        } else if (event.key === 'Escape') {
          box?.remove();
          box = null;
          return true;
        } else return false;
        paint();
        return true;
      },
      onExit: () => {
        box?.remove();
        box = null;
        cur = null;
      },
    };
  };
}

export const SlashMenu = Extension.create({
  name: 'slashMenu',
  addProseMirrorPlugins() {
    const hasNoteLinks = () => this.editor.extensionManager.extensions.some((e) => e.name === 'noteLink');
    return [
      Suggestion<BlockDef, BlockDef>({
        editor: this.editor,
        char: '/',
        items: ({ query }) =>
          filterBlocks(query).filter((b) => (b.id !== 'notelink' || hasNoteLinks()) && (b.id !== 'database' || !!this.editor.extensionManager.extensions.find((e) => e.name === 'database')?.options.embed) && (b.id !== 'image' || hasImages(this.editor))),
        command: ({ editor, range, props }) => {
          props.run(editor.chain().focus().deleteRange(range)).run();
        },
        render: listMenu<BlockDef>((b) => [t(b.label), t(b.hint), b.id], t('Không có khối phù hợp'), 'np-slash'),
      }),
    ];
  },
});

// --- bubble toolbar -----------------------------------------------------------------------------

const swatches = (apply: (c: PaletteColor | null) => void, kind: 'text' | 'bg') => {
  const row = el('div', 'np-swatches');
  const none = el('button', 'np-swatch np-swatch-none', '∅');
  none.type = 'button';
  none.title = t('Mặc định');
  keepFocus(none);
  none.addEventListener('click', () => apply(null));
  row.append(none);
  for (const c of PALETTE) {
    const b = el('button', `np-swatch np-swatch-${kind}`, kind === 'text' ? 'A' : '');
    b.type = 'button';
    b.title = t(COLOR_LABEL[c]);
    b.dataset.color = c;
    keepFocus(b);
    b.addEventListener('click', () => apply(c));
    row.append(b);
  }
  return row;
};

export function createBubble(getEditor: () => Editor) {
  const root = el('div', 'np-bubble');
  const main = el('div', 'np-bubble-row');
  const panel = el('div', 'np-bubble-panel');
  root.append(main, panel);
  const btns: [string, string, string, (e: Editor) => void, (e: Editor) => boolean][] = [
    ['B', t('Đậm'), 'np-b', (e) => e.chain().focus().toggleBold().run(), (e) => e.isActive('bold')],
    ['I', t('Nghiêng'), 'np-i', (e) => e.chain().focus().toggleItalic().run(), (e) => e.isActive('italic')],
    ['U', t('Gạch chân'), 'np-u', (e) => e.chain().focus().toggleMark('underline').run(), (e) => e.isActive('underline')],
    ['S', t('Gạch ngang'), 'np-s', (e) => e.chain().focus().toggleStrike().run(), (e) => e.isActive('strike')],
    ['</>', t('Mã'), 'np-c', (e) => e.chain().focus().toggleCode().run(), (e) => e.isActive('code')],
  ];
  const active: (() => void)[] = [];
  const mk = (label: string, title: string, cls: string, run: () => void, isOn: () => boolean) => {
    const b = el('button', `np-tb ${cls}`, label);
    b.type = 'button';
    b.title = title;
    keepFocus(b);
    b.addEventListener('click', run);
    active.push(() => b.classList.toggle('is-active', isOn()));
    main.append(b);
    return b;
  };
  for (const [l, t, c, run, on] of btns) mk(l, t, c, () => run(getEditor()), () => on(getEditor()));

  const show = (content: HTMLElement | null) => {
    panel.replaceChildren(...(content ? [content] : []));
    panel.style.display = content ? '' : 'none';
  };
  show(null);
  let open: 'link' | 'text' | 'bg' | null = null;
  const toggle = (which: 'link' | 'text' | 'bg', build: () => HTMLElement) => {
    open = open === which ? null : which;
    show(open ? build() : null);
  };

  mk(t('Liên kết'), t('Liên kết'), 'np-link', () => toggle('link', () => {
    const e = getEditor();
    const form = el('form', 'np-link-form');
    const input = el('input', 'np-link-input');
    input.placeholder = 'https://…';
    input.value = (e.getAttributes('link').href as string) ?? '';
    const ok = el('button', 'np-tb', 'OK');
    ok.type = 'submit';
    form.append(input, ok);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const raw = input.value.trim();
      // relative note paths: encode spaces/brackets so the Markdown link stays a link after reload
      const href = /^[a-z][a-z0-9+.-]*:|^#/i.test(raw) ? raw : raw.replace(/[ ()<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
      const ch = e.chain().focus().extendMarkRange('link');
      (href ? ch.setLink({ href }) : ch.unsetLink()).run();
      open = null;
      show(null);
    });
    queueMicrotask(() => input.focus());
    return form;
  }), () => getEditor().isActive('link'));

  mk('A', t('Màu chữ'), 'np-color', () => toggle('text', () => swatches((c) => {
    setTextStyle(getEditor(), { color: c });
  }, 'text')), () => getEditor().isActive('textColor'));

  mk(t('Nền'), t('Màu nền (highlight)'), 'np-bg', () => toggle('bg', () => swatches((c) => {
    const ch = getEditor().chain().focus();
    (c ? ch.setMark('highlight', { color: c }) : ch.unsetMark('highlight')).run();
  }, 'bg')), () => getEditor().isActive('highlight'));

  return {
    element: root,
    refresh: () => active.forEach((f) => f()),
    reset: () => {
      open = null;
      show(null);
    },
    extension: () =>
      BubbleMenu.configure({
        element: root,
        shouldShow: ({ editor, state }) => {
          const { selection } = state;
          if (selection.empty || !editor.isEditable) return false;
          if (editor.isActive('codeBlock')) return false;
          return !('node' in selection && (selection as unknown as { node?: PMNode }).node);
        },
      }),
  };
}

// --- drag handle + block menu -------------------------------------------------------------------

export function createBlockHandle(getEditor: () => Editor, menuHost: HTMLElement) {
  const handle = el('div', 'np-handle');
  const grip = el('button', 'np-grip', '⋮⋮');
  grip.type = 'button';
  grip.title = t('Kéo để di chuyển, bấm để mở menu');
  grip.setAttribute('aria-label', t('Menu khối'));
  handle.append(grip);

  let node: PMNode | null = null;
  const find = (): { pos: number; node: PMNode } | null => {
    if (!node) return null;
    let found: { pos: number; node: PMNode } | null = null;
    getEditor().state.doc.descendants((n, pos) => {
      if (found) return false;
      if (n === node) found = { pos, node: n };
      return !found;
    });
    return found;
  };

  let menu: HTMLElement | null = null;
  const close = () => {
    menu?.remove();
    menu = null;
    document.removeEventListener('mousedown', onDoc, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const onDoc = (e: MouseEvent) => {
    if (menu && !menu.contains(e.target as Node) && !grip.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };

  const colorBlock = (kind: 'textColor' | 'highlight', c: PaletteColor | null) => {
    const t = find();
    if (!t) return;
    const e = getEditor();
    const type = e.schema.marks[kind];
    const from = t.pos + 1, to = t.pos + t.node.nodeSize - 1;
    const tr = e.state.tr;
    if (kind === 'textColor') {
      setTextStyle(e, { color: c }, { from, to });
    } else {
      if (c) tr.addMark(from, to, type.create({ color: c }));
      else tr.removeMark(from, to, type);
      e.view.dispatch(tr);
    }
    close();
  };

  /** Notion-style block colour: wrap the block in (or recolour / unwrap) a `colorBlock` box. */
  const bgBlock = (c: PaletteColor | null) => {
    const t = find();
    if (!t) return;
    const e = getEditor();
    const type = e.schema.nodes.colorBlock;
    const $p = e.state.doc.resolve(t.pos);
    const host = t.node.type === type ? { pos: t.pos, node: t.node } : $p.depth && $p.parent.type === type ? { pos: $p.before(), node: $p.parent } : null;
    const tr = e.state.tr;
    if (host) {
      if (c) tr.setNodeMarkup(host.pos, undefined, { color: c });
      else tr.replaceWith(host.pos, host.pos + host.node.nodeSize, host.node.content);
    } else if (c && ['doc', 'callout', 'toggle'].includes($p.parent.type.name)) {
      tr.replaceWith(t.pos, t.pos + t.node.nodeSize, type.create({ color: c }, t.node));
    }
    if (tr.docChanged) e.view.dispatch(tr);
    close();
  };

  const turnInto = (b: BlockDef) => {
    const t = find();
    if (!t) return;
    getEditor()
      .chain()
      .command(({ tr }) => {
        tr.setSelection(TextSelection.near(tr.doc.resolve(t.pos + 1)));
        return true;
      })
      .focus()
      .run();
    b.run(getEditor().chain().focus()).run();
    close();
  };

  const remove = () => {
    const t = find();
    if (!t) return;
    getEditor().chain().focus().deleteRange({ from: t.pos, to: t.pos + t.node.nodeSize }).run();
    close();
  };
  const duplicate = () => {
    const t = find();
    if (!t) return;
    getEditor().chain().focus().insertContentAt(t.pos + t.node.nodeSize, t.node.toJSON()).run();
    close();
  };

  const open = () => {
    if (menu || !find()) return;
    menu = el('div', 'np-menu np-blockmenu');
    const row = (label: string, run: () => void, cls = '') => {
      const b = el('button', `np-menu-item ${cls}`);
      b.type = 'button';
      b.append(el('span', 'np-menu-label', label));
      keepFocus(b);
      b.addEventListener('click', run);
      menu!.append(b);
      return b;
    };
    const accordion = (label: string, build: () => HTMLElement) => {
      const sub = el('div', 'np-submenu');
      let openSub = false;
      row(label + ' ›', () => {
        openSub = !openSub;
        sub.replaceChildren(...(openSub ? [build()] : []));
      });
      menu!.append(sub);
    };
    accordion(t('Chuyển thành…'), () => {
      const list = el('div', 'np-turn-list');
      for (const b of BLOCKS.filter((x) => x.turn)) {
        const r = el('button', 'np-menu-item np-menu-sub', b.label);
        r.type = 'button';
        r.dataset.block = b.id;
        keepFocus(r);
        r.addEventListener('click', () => turnInto(b));
        list.append(r);
      }
      return list;
    });
    accordion(t('Màu chữ'), () => swatches((c) => colorBlock('textColor', c), 'text'));
    accordion(t('Màu nền khối'), () => swatches(bgBlock, 'bg'));
    accordion(t('Tô nền chữ'), () => swatches((c) => colorBlock('highlight', c), 'bg'));
    row(t('Nhân bản'), duplicate, 'np-dup');
    row(t('Xoá'), remove, 'np-del');
    const r = grip.getBoundingClientRect();
    menuHost.append(menu);
    clampFixed(menu, r.right + 6, r.top);
    document.addEventListener('mousedown', onDoc, true);
    document.addEventListener('keydown', onKey, true);
  };
  grip.addEventListener('click', () => (menu ? close() : open()));

  return {
    element: handle,
    close,
    api: { turnInto, remove, duplicate, colorBlock, find, open },
    extension: () =>
      DragHandle.configure({
        render: () => handle,
        onNodeChange: ({ node: n }) => {
          if (n || !menu) node = n; // keep the target while the menu is open
        },
      }),
  };
}

// --- sticky formatting toolbar ------------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg';
/** 4-line paragraph icon, lines aligned left / center / right / justified */
const alignIcon = (kind: 'left' | 'center' | 'right' | 'justify') => {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  [12, 8, 12, 6].forEach((w, i) => {
    const len = kind === 'justify' ? 12 : w;
    const x = kind === 'center' ? (16 - len) / 2 : kind === 'right' ? 14 - len : 2;
    const l = document.createElementNS(SVG, 'line');
    l.setAttribute('x1', String(x));
    l.setAttribute('x2', String(x + len));
    l.setAttribute('y1', String(3 + i * 3.4));
    l.setAttribute('y2', String(3 + i * 3.4));
    l.setAttribute('stroke', 'currentColor');
    l.setAttribute('stroke-width', '1.4');
    svg.append(l);
  });
  return svg;
};

const TYPES: [string, string][] = [['paragraph', tk('Văn bản')], ['h1', tk('Tiêu đề 1')], ['h2', tk('Tiêu đề 2')], ['h3', tk('Tiêu đề 3')]];

export function createToolbar(getEditor: () => Editor, noteLinks = false, images = false) {
  const root = el('div', 'np-toolbar');
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', t('Định dạng văn bản'));
  const pop = el('div', 'np-tb-pop');
  pop.style.display = 'none';
  const refreshers: (() => void)[] = [];
  const run = (fn: (e: Editor) => unknown) => () => void fn(getEditor());
  const block = (id: string) => () => {
    const b = BLOCKS.find((x) => x.id === id)!;
    b.run(getEditor().chain().focus()).run();
  };

  const select = (label: string, cls: string, options: [string, string][], onChange: (v: string) => void, read: (e: Editor) => string) => {
    const s = el('select', `np-sel ${cls}`);
    s.title = label;
    s.setAttribute('aria-label', label);
    for (const [v, t] of options) {
      const o = el('option', '', t);
      o.value = v;
      s.append(o);
    }
    s.addEventListener('change', () => onChange(s.value));
    refreshers.push(() => {
      s.value = read(getEditor());
    });
    root.append(s);
  };
  const button = (label: string, cls: string, content: string | SVGElement, onClick: () => void, isOn?: (e: Editor) => boolean) => {
    const b = el('button', `np-tb ${cls}`);
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(content);
    keepFocus(b);
    b.addEventListener('click', onClick);
    if (isOn)
      refreshers.push(() => {
        const on = isOn(getEditor());
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    root.append(b);
    return b;
  };
  const sep = () => root.append(el('span', 'np-tb-sep'));
  const style = (e: Editor) => e.getAttributes('textColor') as { color?: string; font?: string; size?: string };

  select(t('Kiểu khối'), 'np-sel-type', TYPES.map(([v, l]): [string, string] => [v, t(l)]), (v) => block(v)(), (e) => {
    for (const l of [1, 2, 3]) if (e.isActive('heading', { level: l })) return `h${l}`;
    return 'paragraph';
  });
  select(t('Phông chữ'), 'np-sel-font', [['', t('Mặc định')], ...FONTS.map((f): [string, string] => [f, t(FONT_LABEL[f])])], (v) => setTextStyle(getEditor(), { font: v || null }), (e) => style(e).font ?? '');
  select(t('Cỡ chữ'), 'np-sel-size', [['', t('Cỡ thường')], ...SIZES.map((f): [string, string] => [f, t(SIZE_LABEL[f])])], (v) => setTextStyle(getEditor(), { size: v || null }), (e) => style(e).size ?? '');
  sep();

  let open: 'text' | 'bg' | null = null;
  const closePop = () => {
    open = null;
    pop.replaceChildren();
    pop.style.display = 'none';
    document.removeEventListener('mousedown', onDocDown, true);
    document.removeEventListener('keydown', onPopKey, true);
  };
  const onDocDown = (ev: MouseEvent) => {
    if (!pop.contains(ev.target as Node) && !root.contains(ev.target as Node)) closePop();
  };
  const onPopKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') closePop();
  };
  const togglePop = (which: 'text' | 'bg', anchor: () => HTMLElement) => () => {
    if (open === which) return closePop();
    open = which;
    pop.replaceChildren(
      swatches((c) => {
        if (which === 'text') setTextStyle(getEditor(), { color: c });
        else {
          const ch = getEditor().chain().focus();
          (c ? ch.setMark('highlight', { color: c }) : ch.unsetMark('highlight')).run();
        }
        closePop();
      }, which),
    );
    pop.style.display = '';
    const btnRect = anchor().getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const left = Math.max(8, btnRect.left - wrapRect.left);
    pop.style.left = `${left}px`;
    document.addEventListener('mousedown', onDocDown, true);
    document.addEventListener('keydown', onPopKey, true);
  };
  let colorBtn: HTMLButtonElement;
  let bgBtn: HTMLButtonElement;
  colorBtn = button(t('Màu chữ'), 'np-color', 'A', togglePop('text', () => colorBtn), (e) => !!style(e).color);
  bgBtn = button(t('Màu nền (highlight)'), 'np-bg', t('Nền'), togglePop('bg', () => bgBtn), (e) => e.isActive('highlight'));
  sep();
  button(t('Đậm'), 'np-b', 'B', run((e) => e.chain().focus().toggleBold().run()), (e) => e.isActive('bold'));
  button(t('Nghiêng'), 'np-i', 'I', run((e) => e.chain().focus().toggleItalic().run()), (e) => e.isActive('italic'));
  button(t('Gạch chân'), 'np-u', 'U', run((e) => e.chain().focus().toggleMark('underline').run()), (e) => e.isActive('underline'));
  button(t('Gạch ngang'), 'np-s', 'S', run((e) => e.chain().focus().toggleStrike().run()), (e) => e.isActive('strike'));
  button(t('Mã'), 'np-c', '</>', run((e) => e.chain().focus().toggleCode().run()), (e) => e.isActive('code'));
  sep();

  const align = (e: Editor) => ((e.getAttributes('paragraph').align ?? e.getAttributes('heading').align ?? 'left') as string);
  const setAlign = (v: 'left' | 'center' | 'right' | 'justify') => () => {
    const a = v === 'left' ? null : v;
    getEditor().chain().focus().updateAttributes('paragraph', { align: a }).updateAttributes('heading', { align: a }).run();
  };
  // alignment is only saved (as <div data-align>) for top-level / callout / toggle text blocks: disable it elsewhere
  const canAlign = (e: Editor) => {
    const { $from } = e.state.selection;
    return $from.depth >= 1 && ['paragraph', 'heading'].includes($from.parent.type.name) && ['doc', 'callout', 'toggle', 'colorBlock'].includes($from.node(-1).type.name);
  };
  for (const [v, label] of [['left', tk('Căn trái')], ['center', tk('Căn giữa')], ['right', tk('Căn phải')], ['justify', tk('Căn đều hai bên')]] as const) {
    const b = button(t(label), `np-align-${v}`, alignIcon(v), setAlign(v), (e) => align(e) === v);
    refreshers.push(() => void (b.disabled = !canAlign(getEditor())));
  }
  sep();

  button(t('Checklist (việc cần làm)'), 'np-ins-task', '☑ Checklist', block('checklist'), (e) => e.isActive('taskList'));
  button(t('Toggle (danh sách thu gọn)'), 'np-ins-toggle', '▸ Toggle', block('toggle'), (e) => e.isActive('toggle'));
  button(t('Danh sách'), 'np-ins-list', t('• Danh sách'), block('bullet'), (e) => e.isActive('bulletList'));
  button('Callout', 'np-ins-callout', '❝ Callout', block('callout-note'), (e) => e.isActive('callout'));
  if (noteLinks) button(t('Liên kết tới ghi chú (hoặc gõ [[)'), 'np-ins-notelink', t('↗ Ghi chú'), block('notelink'));
  if (images) button(t('Chèn ảnh (hoặc dán / kéo thả ảnh vào ghi chú)'), 'np-ins-image', t('▣ Ảnh'), () => pickImages(getEditor()));

  const wrap = el('div', 'np-toolbar-wrap');
  wrap.append(root, pop);
  return {
    element: wrap,
    refresh: () => refreshers.forEach((f) => f()),
    destroy: () => closePop(),
  };
}
