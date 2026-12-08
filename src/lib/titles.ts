/** File-name-safe title: no path separators or characters other systems reject; '' when nothing usable. */
export const fileTitle = (t: string) =>
  t.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();

/** Swap the note's leading `# old` heading (after frontmatter) for `# next`; unchanged when it has none. */
export function retitle(content: string, old: string, next: string): string {
  const fm = /^\uFEFF?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(content)?.[0] ?? '';
  const body = content.slice(fm.length);
  const m = /^(\s*)# (.*?)[ \t]*(\r?\n|$)/.exec(body);
  return m && m[2].trim() === old ? fm + m[1] + `# ${next}` + m[3] + body.slice(m[0].length) : content;
}
