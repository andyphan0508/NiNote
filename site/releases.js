// Release notes and installers come straight from GitHub Releases: publishing a release updates the site.
export const REPO = 'andyphan0508/NiNote';

export const PLATFORMS = [
  { id: 'mac', ext: '.dmg', label: 'macOS (.dmg)' },
  { id: 'win', ext: '.exe', label: 'Windows (.exe)' },
  { id: 'deb', ext: '.deb', label: 'Ubuntu / Debian (.deb)' },
  { id: 'rpm', ext: '.rpm', label: 'Fedora / RHEL (.rpm)' },
];

export const installers = (release) =>
  PLATFORMS.flatMap((p) => {
    const file = release.assets.find((a) => a.name.endsWith(p.ext));
    return file ? [{ ...p, url: file.browser_download_url, mb: Math.round(file.size / 1048576) }] : [];
  });

/** The small Markdown subset release notes use. Text only ever becomes text nodes. */
export function renderNotes(markdown, doc = document) {
  const root = doc.createElement('div');
  const inline = (el, text) => {
    for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\))/)) {
      const link = /^\[([^\]]+)\]\((https:[^)]+)\)$/.exec(part);
      let node;
      if (link) {
        node = doc.createElement('a');
        node.href = link[2];
        node.textContent = link[1];
      } else if (/^\*\*.+\*\*$/.test(part)) {
        node = doc.createElement('strong');
        node.textContent = part.slice(2, -2);
      } else if (/^`.+`$/.test(part)) {
        node = doc.createElement('code');
        node.textContent = part.slice(1, -1);
      } else node = doc.createTextNode(part);
      el.append(node);
    }
  };
  let list = null;
  for (const line of markdown.split(/\r?\n/)) {
    const item = /^\s*[-*] (.*)/.exec(line);
    if (!item) list = null;
    if (!line.trim()) continue;
    const heading = /^#{1,6} (.*)/.exec(line);
    const el = doc.createElement(item ? 'li' : heading ? 'h3' : 'p');
    inline(el, item?.[1] ?? heading?.[1] ?? line.replace(/^> ?/, ''));
    if (!item) root.append(el);
    else {
      if (!list) root.append((list = doc.createElement('ul')));
      list.append(el);
    }
  }
  return root;
}

export async function fetchReleases() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases`);
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()).filter((r) => !r.draft);
}
