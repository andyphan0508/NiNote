use crate::{HitKind, Result, SearchHit, Workspace};

pub fn fold(s: &str) -> String {
    s.replace('đ', "d").replace('Đ', "D")
}
pub fn fts_query(q: &str) -> Option<String> {
    let toks: Vec<String> = q
        .split_whitespace()
        .map(|t| fold(t).replace('"', ""))
        .filter(|t| !t.is_empty())
        .map(|t| format!("\"{t}\"*"))
        .collect();
    (!toks.is_empty()).then(|| toks.join(" "))
}

/// Map a snippet taken from the folded column back onto the original text (fold is 1:1 per char).
pub(crate) fn map_snippet(folded_snippet: &str, body_raw: &str) -> String {
    let (lead, rest) = match folded_snippet.strip_prefix('…') {
        Some(r) => ("…", r),
        None => ("", folded_snippet),
    };
    let (rest, trail) = match rest.strip_suffix('…') {
        Some(r) => (r, "…"),
        None => (rest, ""),
    };
    // plain chars + marker positions (char index into plain)
    let mut plain: Vec<char> = Vec::new();
    let mut marks: Vec<(usize, char)> = Vec::new();
    for c in rest.chars() {
        if c == '\u{2}' || c == '\u{3}' {
            marks.push((plain.len(), c));
        } else {
            plain.push(c);
        }
    }
    let folded_body: Vec<char> = fold(body_raw).chars().collect();
    let raw: Vec<char> = body_raw.chars().collect();
    let start = if plain.is_empty() {
        None
    } else {
        folded_body.windows(plain.len()).position(|w| w == plain.as_slice())
    };
    let Some(start) = start else { return folded_snippet.to_string() };
    let mut out = String::from(lead);
    let mut mi = 0;
    for i in 0..=plain.len() {
        while mi < marks.len() && marks[mi].0 == i {
            out.push(marks[mi].1);
            mi += 1;
        }
        if i < plain.len() {
            out.push(raw[start + i]);
        }
    }
    out.push_str(trail);
    out
}

impl Workspace {
    pub fn search(&self, query: &str, limit: u32) -> Result<Vec<SearchHit>> {
        let Some(q) = fts_query(query) else { return Ok(vec![]) };
        let limit = limit.clamp(1, 100);
        let mut hits: Vec<(f64, SearchHit)> = Vec::new();

        let mut st = self.conn.prepare(
            "SELECT d.id, d.title, bm25(doc_fts, 10.0, 1.0) AS r,
                    snippet(doc_fts, 1, char(2), char(3), '…', 12), doc_fts.body_raw, d.path
             FROM doc_fts JOIN documents d ON d.id = doc_fts.rowid
             WHERE doc_fts MATCH ?1 ORDER BY r LIMIT ?2",
        )?;
        let rows = st.query_map(rusqlite::params![q, limit], |r| {
            let raw: String = r.get(4)?;
            let snippet: String = r.get(3)?;
            Ok((r.get::<_, f64>(2)?, SearchHit {
                kind: HitKind::Doc,
                id: r.get(0)?,
                title: r.get(1)?,
                snippet: map_snippet(&snippet, &raw),
                path: Some(r.get(5)?),
            }))
        })?;
        for row in rows {
            hits.push(row?);
        }

        let mut st = self.conn.prepare(
            "SELECT t.id, t.title, bm25(task_fts, 10.0, 1.0) AS r
             FROM task_fts JOIN tasks t ON t.id = task_fts.rowid
             WHERE task_fts MATCH ?1 ORDER BY r LIMIT ?2",
        )?;
        let rows = st.query_map(rusqlite::params![q, limit], |r| {
            Ok((r.get::<_, f64>(2)?, r.get::<_, i64>(0)?, r.get::<_, String>(1)?))
        })?;
        for row in rows {
            let (rank, id, title) = row?;
            hits.push((rank, SearchHit { kind: HitKind::Task, id, title, snippet: String::new(), path: None }));
        }

        hits.sort_by(|a, b| a.0.total_cmp(&b.0));
        hits.truncate(limit as usize);
        Ok(hits.into_iter().map(|(_, h)| h).collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::temp_ws;

    fn add_doc(ws: &Workspace, id: i64, title: &str, body: &str) {
        ws.conn
            .execute(
                "INSERT INTO documents(id,path,title,content_hash,size,mtime_ms,created_at,updated_at) VALUES (?1,?2,?3,'h',0,0,0,0)",
                rusqlite::params![id, format!("{id}.md"), title],
            )
            .unwrap();
        ws.conn
            .execute(
                "INSERT INTO doc_fts(rowid,title,body,body_raw) VALUES (?1,?2,?3,?4)",
                rusqlite::params![id, fold(title), fold(body), body],
            )
            .unwrap();
    }
    fn add_task(ws: &Workspace, title: &str) {
        ws.conn
            .execute("INSERT INTO tasks(title,created_at,updated_at) VALUES (?1,0,0)", [title])
            .unwrap();
    }
    fn ids(ws: &Workspace, q: &str) -> Vec<i64> {
        ws.search(q, 20).unwrap().iter().map(|h| h.id).collect()
    }

    #[test]
    fn fold_d_stroke() {
        assert_eq!(fold("Đường đi"), "Dường di");
    }

    #[test]
    fn vietnamese_diacritics_insensitive() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "Sổ tay", "ghi chú hằng ngày");
        assert_eq!(ids(&ws, "ghi chu"), vec![1]);
        assert_eq!(ids(&ws, "ghi chú"), vec![1]);
    }

    #[test]
    fn d_stroke_folded() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "con đường nhỏ");
        for q in ["duong", "Duong", "đường", "ĐƯỜNG"] {
            assert_eq!(ids(&ws, q), vec![1], "{q}");
        }
    }

    #[test]
    fn snippet_keeps_original_diacritics() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "con đường nhỏ");
        let h = ws.search("duong", 5).unwrap();
        assert!(h[0].snippet.contains("\u{2}đường\u{3}"), "{:?}", h[0].snippet);
    }

    #[test]
    fn prefix_match() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "ghi chú hằng ngày");
        assert_eq!(ids(&ws, "ghi ch"), vec![1]);
    }

    #[test]
    fn hostile_query_no_error() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "hello a b");
        for q in ["\"", "*", "NEAR(", "AND", "-x", "a:b", "(", "\"\"", "OR NOT", "a\"b"] {
            ws.search(q, 10).unwrap();
        }
    }

    #[test]
    fn task_title_searchable() {
        let (_d, ws) = temp_ws();
        add_task(&ws, "Viết báo cáo đường dây");
        let h = ws.search("duong day", 5).unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].kind, HitKind::Task);
        assert_eq!(h[0].title, "Viết báo cáo đường dây");
        assert_eq!(h[0].snippet, "");
    }

    #[test]
    fn deleted_doc_not_found() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "findme");
        assert_eq!(ids(&ws, "findme"), vec![1]);
        ws.conn.execute("DELETE FROM documents WHERE id=1", []).unwrap();
        assert!(ids(&ws, "findme").is_empty());
    }

    #[test]
    fn empty_query_empty_result() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "x", "y");
        assert!(ws.search("", 10).unwrap().is_empty());
        assert!(ws.search("  \" \"  ", 10).unwrap().is_empty());
    }

    #[test]
    fn title_ranks_above_body() {
        let (_d, ws) = temp_ws();
        add_doc(&ws, 1, "other", "kế hoạch kế hoạch kế hoạch");
        add_doc(&ws, 2, "Kế hoạch", "nothing");
        assert_eq!(ids(&ws, "ke hoach")[0], 2);
    }

    #[test]
    fn limit_clamped() {
        let (_d, ws) = temp_ws();
        for i in 1..=150 {
            add_doc(&ws, i, "t", "common");
        }
        assert_eq!(ws.search("common", 0).unwrap().len(), 1);
        assert_eq!(ws.search("common", 5).unwrap().len(), 5);
        assert_eq!(ws.search("common", 100_000).unwrap().len(), 100);
    }

    #[test]
    fn map_snippet_unit() {
        let raw = "xin chào, con đường nhỏ quanh co";
        let f = fold(raw);
        assert_eq!(f, "xin chào, con dường nhỏ quanh co");
        assert_eq!(
            map_snippet("…con \u{2}dường\u{3} nhỏ…", raw),
            "…con \u{2}đường\u{3} nhỏ…"
        );
        assert_eq!(map_snippet("\u{2}xin\u{3} chào", raw), "\u{2}xin\u{3} chào");
        // not found => folded fallback
        assert_eq!(map_snippet("…zzz \u{2}q\u{3}…", raw), "…zzz \u{2}q\u{3}…");
    }
}
