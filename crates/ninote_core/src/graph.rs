//! Home + graph helpers: recent notes with a plain-text snippet, and the note link graph.
//! Both read the exact file text kept in `doc_fts.body_raw` (no disk reads).
use crate::{DocCard, DocGraph, DocId, DocMeta, DocRow, Result, Workspace};
use std::collections::{BTreeSet, HashMap};

const SNIPPET_CHARS: usize = 160;

/// (from, to, line holding the link)
type Link = (DocId, DocId, String);
/// a note and its exact text
type Note = (DocMeta, String);

impl Workspace {
    /// Most recently modified notes, newest first, with a short plain-text preview.
    pub fn doc_recent(&self, limit: u32) -> Result<Vec<DocCard>> {
        let mut st = self.conn.prepare(
            "SELECT d.id, d.path, d.title, d.icon, d.size, d.mtime_ms, ifnull(f.body_raw, '')
             FROM documents d LEFT JOIN doc_fts f ON f.rowid = d.id
             ORDER BY d.mtime_ms DESC, d.id DESC LIMIT ?1",
        )?;
        let rows = st.query_map([limit], |r| {
            let meta = DocMeta { id: r.get(0)?, path: r.get(1)?, title: r.get(2)?, icon: r.get(3)?, size: r.get(4)?, mtime_ms: r.get(5)? };
            let body: String = r.get(6)?;
            Ok(DocCard { snippet: snippet(&body, &meta.title), meta })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Every note plus the links between them (`[t](rel/path.md)` and `[[Name]]`), deduped, undirected, no self-links.
    pub fn doc_graph(&self) -> Result<DocGraph> {
        let (rows, links) = self.links()?;
        let edges: BTreeSet<(DocId, DocId)> = links.into_iter().map(|(a, b, _)| (a.min(b), a.max(b))).collect();
        Ok(DocGraph { nodes: rows.into_iter().map(|(m, _)| m).collect(), edges: edges.into_iter().collect() })
    }

    /// Notes directly inside `folder` (not its sub-folders), by path, with their frontmatter: an inline database's rows.
    pub fn doc_folder(&self, folder: &str) -> Result<Vec<DocRow>> {
        self.rows_with_head(
            "WHERE substr(d.path, 1, length(?1) + 1) = ?1 || '/' AND instr(substr(d.path, length(?1) + 2), '/') = 0",
            folder.trim_matches('/'),
        )
    }

    /// Every note that has frontmatter, with that frontmatter: one call instead of a read per note (calendar, deadlines).
    pub fn doc_heads(&self) -> Result<Vec<DocRow>> {
        Ok(self.rows_with_head("WHERE ?1 = ?1", "")?.into_iter().filter(|r| !r.head.is_empty()).collect())
    }

    fn rows_with_head(&self, filter: &str, arg: &str) -> Result<Vec<DocRow>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT d.id, d.path, d.title, d.icon, d.size, d.mtime_ms, ifnull(f.body_raw, '')
             FROM documents d LEFT JOIN doc_fts f ON f.rowid = d.id {filter} ORDER BY d.path"
        ))?;
        let rows = st.query_map([arg], |r| {
            let body: String = r.get(6)?;
            Ok(DocRow {
                meta: DocMeta { id: r.get(0)?, path: r.get(1)?, title: r.get(2)?, icon: r.get(3)?, size: r.get(4)?, mtime_ms: r.get(5)? },
                head: crate::docs::front_head(&body).to_string(),
            })
        })?;
        Ok(rows.collect::<std::result::Result<_, _>>()?)
    }

    /// Notes that link to `id`, by title; the snippet is the (plain-text) line holding the first such link.
    pub fn doc_backlinks(&self, id: DocId) -> Result<Vec<DocCard>> {
        let (rows, links) = self.links()?;
        let ctx: HashMap<DocId, String> = links.into_iter().filter(|(_, to, _)| *to == id).map(|(from, _, line)| (from, line)).collect();
        let mut out: Vec<DocCard> = rows
            .into_iter()
            .filter_map(|(meta, _)| Some(DocCard { snippet: snippet(ctx.get(&meta.id)?, ""), meta }))
            .collect();
        out.sort_by(|a, b| a.meta.title.to_lowercase().cmp(&b.meta.title.to_lowercase()).then(a.meta.id.cmp(&b.meta.id)));
        Ok(out)
    }

    /// All notes with their text, plus directed links (from, to, line of the first such link); no self-links.
    /// ponytail: re-parses every note per call; cache by docsVersion if vaults get large.
    fn links(&self) -> Result<(Vec<Note>, Vec<Link>)> {
        let mut st = self.conn.prepare(
            "SELECT d.id, d.path, d.title, d.icon, d.size, d.mtime_ms, ifnull(f.body_raw, '')
             FROM documents d LEFT JOIN doc_fts f ON f.rowid = d.id ORDER BY d.path",
        )?;
        let rows: Vec<Note> = st
            .query_map([], |r| {
                Ok((DocMeta { id: r.get(0)?, path: r.get(1)?, title: r.get(2)?, icon: r.get(3)?, size: r.get(4)?, mtime_ms: r.get(5)? }, r.get(6)?))
            })?
            .collect::<std::result::Result<_, _>>()?;

        let mut by_path = HashMap::new();
        let mut by_name = HashMap::new();
        for (m, _) in &rows {
            by_path.insert(m.path.to_lowercase(), m.id);
            let no_ext = strip_md(&m.path).to_lowercase();
            by_name.entry(no_ext.rsplit('/').next().unwrap_or(&no_ext).to_string()).or_insert(m.id);
            by_path.entry(format!("{no_ext}#")).or_insert(m.id); // path without extension (wiki links with folders)
            by_name.entry(m.title.to_lowercase()).or_insert(m.id);
        }

        let mut seen = BTreeSet::new();
        let mut links = vec![];
        for (m, body) in &rows {
            let dir = m.path.rsplit_once('/').map_or("", |(d, _)| d);
            for line in strip_code(body).lines() {
                let targets = md_link_targets(line)
                    .into_iter()
                    .filter_map(|t| by_path.get(&resolve(dir, &t)?.to_lowercase()).copied())
                    .chain(wiki_targets(line).into_iter().filter_map(|w| {
                        let w = strip_md(&w).to_lowercase();
                        if w.contains('/') { by_path.get(&format!("{}#", w.trim_start_matches('/'))).copied() } else { by_name.get(&w).copied() }
                    }));
                for t in targets {
                    if t != m.id && seen.insert((m.id, t)) {
                        links.push((m.id, t, line.to_string()));
                    }
                }
            }
        }
        Ok((rows, links))
    }
}

fn strip_md(p: &str) -> &str {
    if p.len() >= 3 && p[p.len() - 3..].eq_ignore_ascii_case(".md") { &p[..p.len() - 3] } else { p }
}

/// Drop fenced code blocks and inline code spans (links inside code are not links).
fn strip_code(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut fence: Option<&str> = None;
    for line in s.lines() {
        let t = line.trim_start();
        let marker = if t.starts_with("```") { Some("```") } else if t.starts_with("~~~") { Some("~~~") } else { None };
        match (fence, marker) {
            (None, Some(m)) => fence = Some(m),
            (Some(f), Some(m)) if f == m => fence = None,
            (None, None) => {
                let mut in_code = false;
                for c in line.chars() {
                    if c == '`' {
                        in_code = !in_code;
                    } else if !in_code {
                        out.push(c);
                    }
                }
                out.push('\n');
            }
            _ => {}
        }
    }
    out
}

/// Destinations of inline links/images `](dest)`, `](<dest>)`.
fn md_link_targets(s: &str) -> Vec<String> {
    let mut out = vec![];
    let mut rest = s;
    while let Some(i) = rest.find("](") {
        rest = &rest[i + 2..];
        let dest = if let Some(r) = rest.strip_prefix('<') {
            r.split_once('>').map(|(d, _)| d)
        } else {
            // note paths often contain raw spaces (the editor writes them as-is): `](Kế hoạch.md)`
            let whole = rest.split([')', '\n']).next().unwrap_or("");
            let path = whole.split('#').next().unwrap_or("").trim();
            if path.len() >= 3 && path[path.len() - 3..].eq_ignore_ascii_case(".md") {
                Some(whole.trim())
            } else {
                Some(rest.split(|c: char| c == ')' || c.is_whitespace()).next().unwrap_or(""))
            }
        };
        if let Some(d) = dest.filter(|d| !d.is_empty()) {
            out.push(d.to_string());
        }
    }
    out
}

/// `[[Name]]`, `[[Name|alias]]`, `[[Name#heading]]` → `Name`.
fn wiki_targets(s: &str) -> Vec<String> {
    let mut out = vec![];
    let mut rest = s;
    while let Some(i) = rest.find("[[") {
        rest = &rest[i + 2..];
        let Some(end) = rest.find("]]") else { break };
        let inner = &rest[..end];
        let name = inner.split('|').next().unwrap_or("").split('#').next().unwrap_or("").trim();
        if !name.is_empty() && !inner.contains('\n') {
            out.push(name.to_string());
        }
        rest = &rest[end + 2..];
    }
    out
}

/// Workspace-relative path for a link written in a note under `dir`, or None for external / non-note links.
fn resolve(dir: &str, dest: &str) -> Option<String> {
    let lower = dest.to_ascii_lowercase();
    if lower.contains("://") || lower.starts_with("mailto:") || dest.starts_with('#') {
        return None;
    }
    let dest = dest.split(['#', '?']).next()?;
    let dest = percent_decode(dest);
    if !dest.to_ascii_lowercase().ends_with(".md") {
        return None;
    }
    let mut parts: Vec<&str> = if dest.starts_with('/') { vec![] } else { dir.split('/').filter(|p| !p.is_empty()).collect() };
    for seg in dest.split('/') {
        match seg {
            "" | "." => {}
            ".." => {
                parts.pop()?;
            }
            s => parts.push(s),
        }
    }
    Some(parts.join("/"))
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%'
            && i + 2 < b.len()
            && let Ok(v) = u8::from_str_radix(std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("x"), 16)
        {
            out.push(v);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Plain-text preview: no frontmatter, no title heading, no Markdown/HTML syntax, no code.
pub(crate) fn snippet(content: &str, title: &str) -> String {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut lines: Vec<&str> = content.lines().collect();
    if lines.first().is_some_and(|l| l.trim_end() == "---")
        && let Some(end) = lines[1..].iter().position(|l| matches!(l.trim_end(), "---" | "..."))
    {
        lines.drain(..end + 2);
    }
    let text = strip_code(&lines.join("\n"));
    let mut out = String::new();
    let mut title_seen = false;
    for line in text.lines() {
        let mut l = line.trim();
        while let Some(r) = l.strip_prefix('>') {
            l = r.trim_start();
        }
        if l.starts_with('#') {
            let h = l.trim_start_matches('#').trim();
            if !title_seen && h == title {
                title_seen = true;
                continue;
            }
            l = h;
        }
        if l.starts_with("[!") {
            l = l.split_once(']').map_or("", |(_, r)| r.trim());
        }
        for p in ["- [ ] ", "- [x] ", "- [X] ", "* [ ] ", "* [x] ", "- ", "* ", "+ "] {
            if let Some(r) = l.strip_prefix(p) {
                l = r;
                break;
            }
        }
        if let Some((n, r)) = l.split_once(". ")
            && !n.is_empty()
            && n.chars().all(|c| c.is_ascii_digit())
        {
            l = r;
        }
        if l.chars().all(|c| matches!(c, '-' | '*' | '_' | '|' | ':' | ' ')) {
            continue; // rules, table separators, blank
        }
        let clean = inline_plain(l);
        if clean.is_empty() {
            continue;
        }
        if !out.is_empty() {
            out.push(' ');
        }
        out.push_str(&clean);
        if out.chars().count() > SNIPPET_CHARS {
            break;
        }
    }
    if out.chars().count() > SNIPPET_CHARS {
        out = out.chars().take(SNIPPET_CHARS).collect::<String>().trim_end().to_string() + "…";
    }
    out
}

/// Strip HTML tags, images, link targets and emphasis markers from one line.
fn inline_plain(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let c: Vec<char> = s.chars().collect();
    let mut i = 0;
    while i < c.len() {
        match c[i] {
            '<' if c[i + 1..].iter().position(|&x| x == '>').is_some() && c.get(i + 1).is_some_and(|x| x.is_ascii_alphabetic() || *x == '/') => {
                i += c[i..].iter().position(|&x| x == '>').unwrap() + 1;
            }
            '!' if c.get(i + 1) == Some(&'[') => {
                // image: drop alt + target
                match c[i..].iter().position(|&x| x == ')') {
                    Some(p) => i += p + 1,
                    None => i += 1,
                }
            }
            ']' if c.get(i + 1) == Some(&'(') => {
                i += c[i..].iter().position(|&x| x == ')').map_or(1, |p| p + 1);
            }
            '[' | ']' | '*' | '_' | '~' | '=' | '`' | '|' => i += 1,
            ch => {
                out.push(ch);
                i += 1;
            }
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::temp_ws;

    #[test]
    fn snippet_is_plain_text() {
        let md = "---\ntitle: T\n---\n# T\n\n> [!note] Ghi chú\n> - [ ] việc **đậm** <span data-color=\"red\">đỏ</span>\n\n```\ncode()\n```\n\n![ảnh](a.png) xem [liên kết](b.md) và `mã`\n\n| a | b |\n|---|---|\n";
        assert_eq!(snippet(md, "T"), "Ghi chú việc đậm đỏ xem liên kết và a b");
        let long = "x ".repeat(200);
        let s = snippet(&long, "");
        assert!(s.ends_with('…') && s.chars().count() <= SNIPPET_CHARS + 1);
    }

    #[test]
    fn resolve_rules() {
        assert_eq!(resolve("A/b", "../c/D%20e.md#h").as_deref(), Some("A/c/D e.md"));
        assert_eq!(resolve("A", "./x.md").as_deref(), Some("A/x.md"));
        assert_eq!(resolve("A", "/x.md").as_deref(), Some("x.md"));
        assert_eq!(resolve("", "../x.md"), None);
        assert_eq!(resolve("", "https://e.com/x.md"), None);
        assert_eq!(resolve("", "img.png"), None);
        assert_eq!(md_link_targets("[a](<s p.md>) [b](c.md \"t\") [c](Kế hoạch quý 1.md) [d](../Dự án/x y.md#h)"), vec!["s p.md", "c.md", "Kế hoạch quý 1.md", "../Dự án/x y.md#h"]);
        assert_eq!(resolve("Dự án/sub", "../Kế hoạch quý 1.md#h").as_deref(), Some("Dự án/Kế hoạch quý 1.md"));
        assert_eq!(wiki_targets("[[Name|alias]] [[Other#h]] [[]]"), vec!["Name", "Other"]);
    }

    #[test]
    fn graph_edges_and_recent() {
        let (_d, mut ws) = temp_ws();
        let a = ws.doc_create("Dự án/a.md", "# Alpha\n[b](../b.md) [[Gamma]] [self](a.md) [b again](<../b.md>)\n`[[Beta]]`\n").unwrap();
        let b = ws.doc_create("b.md", "# Beta\nlink [web](https://x.y/z.md)\n").unwrap();
        let g = ws.doc_create("Dự án/sub/gamma note.md", "# Gamma\n[[Dự án/a]]\n").unwrap();
        let lone = ws.doc_create("lone.md", "# Lone\n```\n[b](b.md)\n```\n\\[\\[Beta\\]\\]\n").unwrap();
        // exactly what the block editor writes for a link to a note whose name has spaces
        let spaced = ws.doc_create("Dự án/sub/kế hoạch quý 1.md", "# KH\n[KH](../a.md) [g](gamma note.md)\n").unwrap();
        let graph = ws.doc_graph().unwrap();
        assert_eq!(graph.nodes.len(), 5);
        let e = |x: i64, y: i64| (x.min(y), x.max(y));
        let mut want = vec![e(a.id, b.id), e(a.id, g.id), e(spaced.id, a.id), e(spaced.id, g.id)];
        want.sort();
        assert_eq!(graph.edges, want);
        assert!(!graph.edges.iter().any(|(x, y)| *x == lone.id || *y == lone.id));

        let recent = ws.doc_recent(2).unwrap();
        assert_eq!(recent.len(), 2);
        assert!(recent.iter().all(|c| !c.snippet.starts_with('#')));

        // backlinks: directed, sorted by title, snippet = plain text of the linking line
        let back = |id| ws.doc_backlinks(id).unwrap().into_iter().map(|c| (c.meta.id, c.snippet)).collect::<Vec<_>>();
        assert_eq!(back(a.id), vec![(g.id, "Dự án/a".to_string()), (spaced.id, "KH g".to_string())]);
        assert_eq!(back(b.id), vec![(a.id, "b Gamma self b again".to_string())]);
        assert_eq!(back(lone.id), vec![]);

        // database rows: direct children only, frontmatter head only
        ws.doc_create("Dự án/sub/deeper/x.md", "---\nStatus: Doing\n---\nbody").unwrap();
        ws.doc_create("Dự án/sub2/y.md", "y").unwrap();
        let rows = ws.doc_folder("Dự án/sub").unwrap();
        assert_eq!(rows.iter().map(|r| r.meta.id).collect::<Vec<_>>(), vec![g.id, spaced.id]);
        assert!(rows.iter().all(|r| r.head.is_empty()));
        let deeper = ws.doc_folder("/Dự án/sub/deeper/").unwrap();
        assert_eq!(deeper[0].head, "---\nStatus: Doing\n---");
        assert!(ws.doc_folder("nope").unwrap().is_empty());
        // all frontmatter heads in one call; notes without frontmatter are left out
        let heads = ws.doc_heads().unwrap();
        assert_eq!(heads.iter().map(|r| r.head.as_str()).collect::<Vec<_>>(), vec!["---\nStatus: Doing\n---"]);
    }
}
