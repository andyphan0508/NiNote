import { StateField, type Text } from '@codemirror/state';

export interface FrontmatterRange {
  from: number;
  to: number; // end of the closing delimiter line
}

/** Doc starts with a `---` line; ends at the next `---` / `...` line. */
export function findFrontmatter(doc: Text): FrontmatterRange | null {
  if (doc.lines < 2 || doc.line(1).text.trimEnd() !== '---') return null;
  for (let n = 2; n <= doc.lines; n++) {
    const line = doc.line(n);
    const t = line.text.trimEnd();
    if (t === '---' || t === '...') return { from: 0, to: line.to };
  }
  return null;
}

/** String version of findFrontmatter: end offset (exclusive, before the EOL) of the closing delimiter line. */
export function findFrontmatterEnd(text: string): number | null {
  const lines = text.split('\n');
  if (lines.length < 2 || lines[0].trimEnd() !== '---') return null;
  let pos = lines[0].length;
  for (let n = 1; n < lines.length; n++) {
    pos += 1 + lines[n].length;
    const t = lines[n].trimEnd();
    if (t === '---' || t === '...') return pos;
  }
  return null;
}

export const frontmatterField = StateField.define<FrontmatterRange | null>({
  create: (state) => findFrontmatter(state.doc),
  update: (value, tr) => (tr.docChanged ? findFrontmatter(tr.state.doc) : value),
});
