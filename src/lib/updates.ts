import conf from '../../src-tauri/tauri.conf.json';

/** Update check: asks the public GitHub releases list (pre-releases included) whether a newer build exists. No data is sent. */
const REPO = 'andyphan0508/NiNote';
export const APP_VERSION: string = conf.version;
export const RELEASES_URL = `https://github.com/${REPO}/releases`;

export interface Release { tag: string; name: string; url: string; newer: boolean }

/** "v0.1a", "0.1.0-a", "0.2.1" → [major, minor, patch, suffix] */
function parts(v: string): [number, number, number, string] {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?-?([a-z]*)/i.exec(v) ?? [];
  return [Number(m[1] ?? 0), Number(m[2] ?? 0), Number(m[3] ?? 0), (m[4] ?? '').toLowerCase()];
}

/** a > b? A suffixed build ("0.1a") comes before the plain one ("0.1"), and "a" < "b". */
export function isNewer(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  if (x[3] === y[3]) return false;
  if (!x[3] || !y[3]) return !x[3];
  return x[3] > y[3];
}

export async function latestRelease(current = APP_VERSION): Promise<Release | null> {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=1`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
  const [rel] = (await r.json()) as { tag_name: string; name: string | null; html_url: string }[];
  return rel ? { tag: rel.tag_name, name: rel.name || rel.tag_name, url: rel.html_url, newer: isNewer(rel.tag_name, current) } : null;
}
