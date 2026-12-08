//! "Code for this task": rank the files of a linked source folder by how well they match a note's words, and tell
//! frontend from backend. Read-only: it walks and reads, never writes, and never opens dotfiles (`.env`, `.git`, …).
use crate::{CoreError, Result};
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CodeHit {
    /// relative to the repo, `/`-separated
    pub path: String,
    /// "fe" | "be" | "other"
    pub side: &'static str,
    pub score: u32,
    /// 1-based line of the best content match
    pub line: Option<u32>,
    pub snippet: Option<String>,
}

const SKIP_DIRS: &[&str] = &[
    "node_modules", "target", "dist", "build", "out", "vendor", "coverage", "__pycache__", "venv", "bin", "obj",
];
const FE_EXT: &[&str] = &["tsx", "jsx", "vue", "svelte", "astro", "css", "scss", "sass", "less", "html", "dart", "swift"];
const BE_EXT: &[&str] = &[
    "go", "java", "kt", "kts", "scala", "py", "rb", "rs", "php", "cs", "fs", "sql", "ex", "exs", "erl", "clj", "c", "cc",
    "cpp", "h", "hpp", "proto", "graphql",
];
const ANY_EXT: &[&str] = &["ts", "js", "mjs", "cjs", "json", "yaml", "yml", "toml", "md", "sh", "lua", "r", "m", "zig", "nim"];
const FE_DIRS: &[&str] = &["frontend", "client", "web", "ui", "components", "pages", "views", "fe", "app", "screens", "hooks"];
const BE_DIRS: &[&str] = &[
    "backend", "server", "api", "be", "service", "services", "controller", "controllers", "routes", "models",
    "repository", "repositories", "handlers", "migrations", "domain",
];
const STOP: &[&str] = &[
    "the", "and", "for", "with", "from", "this", "that", "fix", "bug", "bugs", "error", "task", "todo", "note", "issue",
    "http", "https", "www", "com",
    // plain-ASCII Vietnamese words that would match code by substring ("con" → const, "trong" → strong)
    "con", "cho", "trong", "khi", "sau", "hay", "van", "nay", "lam", "tren", "cua", "voi", "khong", "nhung", "the", "tra", "thu", "nhu", "moi", "cac", "mot", "cung", "theo", "len", "xem",
];
const MAX_FILES: usize = 20_000;
const MAX_BYTES: u64 = 256 * 1024;

/// lowercase ASCII words of 3+ letters, camelCase split ("StatisticPage" → statistic, page), stopwords dropped
pub fn keywords(text: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    // Vietnamese words with diacritics are dropped whole (never cut into ASCII fragments like "nghi" from "nghiệm")
    for word in text.split(|c: char| !c.is_alphanumeric()).filter(|w| w.is_ascii()) {
        let mut parts = vec![String::new()];
        let mut prev_lower = false;
        for c in word.chars() {
            if c.is_ascii_uppercase() && prev_lower {
                parts.push(String::new());
            }
            prev_lower = c.is_ascii_lowercase() || c.is_ascii_digit();
            parts.last_mut().unwrap().push(c.to_ascii_lowercase());
        }
        let whole = word.to_ascii_lowercase();
        if parts.len() > 1 {
            parts.push(whole);
        }
        for p in parts {
            if p.len() >= 3 && !p.chars().all(|c| c.is_ascii_digit()) && !STOP.contains(&p.as_str()) && !out.contains(&p) {
                out.push(p);
            }
        }
    }
    out.truncate(24);
    out
}

fn side(rel: &str, ext: &str) -> &'static str {
    if FE_EXT.contains(&ext) {
        return "fe";
    }
    if BE_EXT.contains(&ext) {
        return "be";
    }
    // .ts / .js / .json …: the folder decides
    // ponytail: first matching folder wins; a monorepo with odd folder names lands in "other"
    let segs: Vec<String> = rel.split('/').map(str::to_ascii_lowercase).collect();
    for d in &segs[..segs.len().saturating_sub(1)] {
        if FE_DIRS.contains(&d.as_str()) {
            return "fe";
        }
        if BE_DIRS.contains(&d.as_str()) {
            return "be";
        }
    }
    "other"
}

/// Files of `repo` that match `query`, best first. Path hits weigh more than content hits.
pub fn suggest(repo: &Path, query: &str, limit: usize) -> Result<Vec<CodeHit>> {
    if !repo.is_dir() {
        return Err(CoreError::NotFound(repo.display().to_string()));
    }
    let keys = keywords(query);
    if keys.is_empty() {
        return Ok(vec![]);
    }
    let mut hits = vec![];
    let mut stack = vec![repo.to_path_buf()];
    let mut seen = 0usize;
    'walk: while let Some(dir) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            let Ok(ft) = e.file_type() else { continue };
            if name.starts_with('.') || ft.is_symlink() {
                continue;
            }
            let p = e.path();
            if ft.is_dir() {
                if !SKIP_DIRS.contains(&name.as_str()) {
                    stack.push(p);
                }
                continue;
            }
            let ext = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if !(FE_EXT.contains(&ext.as_str()) || BE_EXT.contains(&ext.as_str()) || ANY_EXT.contains(&ext.as_str())) {
                continue;
            }
            seen += 1;
            if seen > MAX_FILES {
                break 'walk;
            }
            let rel = p.strip_prefix(repo).unwrap_or(&p).to_string_lossy().replace('\\', "/");
            let lrel = rel.to_ascii_lowercase();
            let fname = lrel.rsplit('/').next().unwrap_or(&lrel);
            let mut score = 0u32;
            for k in &keys {
                if fname.contains(k.as_str()) {
                    score += 6;
                } else if lrel.contains(k.as_str()) {
                    score += 3;
                }
            }
            let (mut line, mut snippet, mut best) = (None, None, 0usize);
            if e.metadata().map(|m| m.len() <= MAX_BYTES).unwrap_or(false)
                && let Ok(text) = fs::read_to_string(&p)
            {
                let mut content = 0u32;
                for (i, l) in text.lines().enumerate() {
                    let ll = l.to_ascii_lowercase();
                    let n = keys.iter().filter(|k| ll.contains(k.as_str())).count();
                    if n > 0 {
                        content += n as u32;
                        if n > best {
                            best = n;
                            line = Some(i as u32 + 1);
                            snippet = Some(l.trim().chars().take(140).collect());
                        }
                    }
                }
                score += content.min(12);
            }
            if score > 0 {
                hits.push(CodeHit { side: side(&rel, &ext), path: rel, score, line, snippet });
            }
        }
    }
    hits.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.path.cmp(&b.path)));
    hits.truncate(limit);
    Ok(hits)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keywords_split_camel_case_and_drop_noise() {
        assert_eq!(keywords("Fix lỗi Billing - phần InvoicePage, kiểm tra trong nghiệm thu"), ["billing", "invoice", "page", "invoicepage"]);
    }

    #[test]
    fn ranks_fe_and_be_files_and_skips_noise() {
        let d = tempfile::tempdir().unwrap();
        let w = |p: &str, s: &str| {
            let f = d.path().join(p);
            fs::create_dir_all(f.parent().unwrap()).unwrap();
            fs::write(f, s).unwrap();
        };
        w("frontend/src/pages/billing/InvoicePage.tsx", "export function InvoicePage() {\n  return <Table billing />;\n}\n");
        w("backend/internal/billing/invoice_service.go", "package billing\n\n// Invoice for billing\nfunc Count() {}\n");
        w("app/models/invoice.rb", "class Invoice\nend\n");
        w("backend/internal/user/user.go", "package user\n");
        w("node_modules/invoice/index.js", "invoice billing");
        w(".env", "BILLING_INVOICE=secret");
        w("docs/logo.png", "invoice");

        let hits = suggest(d.path(), "Fix lỗi Billing - phần Invoice", 10).unwrap();
        let paths: Vec<_> = hits.iter().map(|h| (h.path.as_str(), h.side)).collect();
        assert_eq!(
            paths,
            [
                ("backend/internal/billing/invoice_service.go", "be"),
                ("frontend/src/pages/billing/InvoicePage.tsx", "fe"),
                ("app/models/invoice.rb", "be"),
            ]
        );
        assert_eq!(hits[0].line, Some(3));
        assert_eq!(hits[0].snippet.as_deref(), Some("// Invoice for billing"));
        assert!(suggest(&d.path().join("nope"), "x", 5).is_err());
    }
}
