import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

const heading = (size: string) => ({ fontSize: size, fontWeight: '700', lineHeight: '1.4' });

export const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '16px', color: 'var(--ds-text)', background: 'transparent' },
  '.cm-scroller': { fontFamily: 'var(--ds-font)', lineHeight: '1.7' },
  '.cm-content': { maxWidth: '780px', margin: '0 auto', padding: '16px 40px 120px', caretColor: 'var(--ds-link)' },
  '.cm-cursor': { borderLeftColor: 'var(--ds-link)', borderLeftWidth: '2px' },
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { background: 'var(--ds-bg-selected-hovered)' },
  '.cm-activeLine': { background: 'transparent' },
  '.cm-np-h1': heading('1.8em'),
  '.cm-np-h2': heading('1.5em'),
  '.cm-np-h3': heading('1.3em'),
  '.cm-np-h4': heading('1.15em'),
  '.cm-np-h5': heading('1.05em'),
  '.cm-np-h6': heading('1em'),
  '.cm-np-code, .cm-np-frontmatter, .cm-np-html': {
    fontFamily: 'var(--ds-font-code)',
    fontSize: '0.875em',
    background: 'var(--ds-bg-neutral)',
    borderRadius: '3px',
  },
  '.cm-np-frontmatter': { color: 'var(--ds-text-subtlest)' },
  '.cm-np-quote': { borderLeft: '2px solid var(--ds-border)', paddingLeft: '16px', color: 'var(--ds-text-subtle)' },
  '.cm-np-hr': { borderBottom: '1px solid var(--ds-border)' },
  '.cm-np-table': { fontFamily: 'var(--ds-font-code)', fontSize: '0.875em' },
  '.cm-np-link': { color: 'var(--ds-link)', textDecoration: 'underline' },
  '.cm-np-task': { margin: '0 4px 0 0', verticalAlign: 'middle' },
});

const highlight = HighlightStyle.define([
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.monospace, fontFamily: 'var(--ds-font-code)' },
]);

export const theme = [editorTheme, syntaxHighlighting(highlight)];
