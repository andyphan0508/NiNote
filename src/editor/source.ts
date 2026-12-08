import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, type KeyBinding } from '@codemirror/view';
import { frontmatterField } from './frontmatter';
import { livePreview } from './livePreview';
import { theme } from './theme';

export interface SourceHandle {
  view: EditorView;
  getContent(): string; // view.state.sliceDoc() — never doc.toString()
  setContent(content: string): void; // view.setState(newState); does NOT call onChange
  destroy(): void;
}

export function detectEol(text: string): '\n' | '\r\n' {
  return text.includes('\r\n') && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n';
}

const wrap = (mark: string): KeyBinding['run'] => (view) => {
  view.dispatch(
    view.state.changeByRange((r) => ({
      changes: [
        { from: r.from, insert: mark },
        { from: r.to, insert: mark },
      ],
      range: EditorSelection.range(r.from + mark.length, r.to + mark.length),
    })),
  );
  return true;
};

export function createSourceEditor(parent: HTMLElement, content: string, onChange: (content: string) => void): SourceHandle {
  const extensions: Extension[] = [
    markdown({ base: markdownLanguage }),
    history(),
    keymap.of([
      { key: 'Mod-b', run: wrap('**') },
      { key: 'Mod-i', run: wrap('*') },
      ...defaultKeymap,
      ...historyKeymap,
    ]),
    EditorView.lineWrapping,
    theme,
    frontmatterField,
    livePreview,
    EditorView.updateListener.of((u) => {
      if (u.docChanged) onChange(u.state.sliceDoc());
    }),
  ];
  const mkState = (text: string) =>
    EditorState.create({ doc: text, extensions: [EditorState.lineSeparator.of(detectEol(text)), ...extensions] });
  const view = new EditorView({ state: mkState(content), parent });
  return {
    view,
    getContent: () => view.state.sliceDoc(),
    setContent: (text) => view.setState(mkState(text)),
    destroy: () => view.destroy(),
  };
}
