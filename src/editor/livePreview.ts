import { ensureSyntaxTree } from '@codemirror/language';
import { type EditorState, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { frontmatterField } from './frontmatter';

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number, // start of `[ ]`; decorations are rebuilt on every doc change so it stays current
  ) {
    super();
  }
  eq(o: CheckboxWidget) {
    return o.checked === this.checked && o.pos === this.pos;
  }
  toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'cm-np-task';
    box.checked = this.checked;
    box.addEventListener('mousedown', (e) => e.preventDefault());
    box.addEventListener('click', (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, // flip only the middle char
        insert: this.checked ? ' ' : 'x' } });
    });
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

const hide = Decoration.replace({});
const blockClass: Record<string, string> = {
  FencedCode: 'cm-np-code',
  CodeBlock: 'cm-np-code',
  Blockquote: 'cm-np-quote',
  HorizontalRule: 'cm-np-hr',
  Table: 'cm-np-table',
  HTMLBlock: 'cm-np-html',
  CommentBlock: 'cm-np-html',
};
const inlineMarks = new Set(['EmphasisMark', 'CodeMark', 'StrikethroughMark']);

function build(state: EditorState): DecorationSet {
  const { doc } = state;
  const out: Range<Decoration>[] = [];
  const fm = state.field(frontmatterField);
  const cursorLines = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let n = doc.lineAt(r.from).number, e = doc.lineAt(r.to).number; n <= e; n++) cursorLines.add(n);
  }
  const active = (from: number, to: number) => {
    for (let n = doc.lineAt(from).number, e = doc.lineAt(to).number; n <= e; n++) if (cursorLines.has(n)) return true;
    return false;
  };
  const lineClass = (from: number, to: number, cls: string) => {
    for (let n = doc.lineAt(from).number, e = doc.lineAt(to).number; n <= e; n++)
      out.push(Decoration.line({ class: cls }).range(doc.line(n).from));
  };

  if (fm) lineClass(fm.from, fm.to, 'cm-np-frontmatter');

  // ponytail: parses at most 50ms; huge docs decorate lazily — raise the budget if needed
  const tree = ensureSyntaxTree(state, doc.length, 50);
  tree?.iterate({
    enter(node) {
      if (node.name === 'Document') return;
      if (fm && node.from < fm.to) return false; // lezer reads frontmatter as HR + setext heading
      const { name, from, to } = node;
      const h = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);
      if (h) lineClass(from, to, `cm-np-h${h[1]}`);
      else if (blockClass[name]) lineClass(from, to, blockClass[name]);
      else if (name === 'TaskMarker') {
        const checked = /[xX]/.test(doc.sliceString(from + 1, from + 2));
        out.push(Decoration.replace({ widget: new CheckboxWidget(checked, from) }).range(from, to));
      } else if (name === 'HeaderMark') {
        if (!active(from, to)) {
          const atx = node.node.parent?.name.startsWith('ATX');
          out.push(hide.range(from, atx ? Math.min(to + 1, doc.lineAt(to).to) : to)); // also eat the space after `#`
        }
      } else if (inlineMarks.has(name)) {
        if (!active(from, to)) out.push(hide.range(from, to));
      } else if (name === 'Link') {
        const marks = node.node.getChildren('LinkMark');
        if (marks.length >= 2 && node.node.getChild('URL')) {
          out.push(Decoration.mark({ class: 'cm-np-link' }).range(marks[0].to, marks[1].from));
          if (!active(from, to)) {
            out.push(hide.range(marks[0].from, marks[0].to));
            out.push(hide.range(marks[1].from, to));
          }
        }
      }
    },
  });
  return Decoration.set(out, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view.state);
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.selectionSet || u.viewportChanged) this.decorations = build(u.state);
    }
  },
  { decorations: (v) => v.decorations },
);
