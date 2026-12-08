//! Images in notes: stored as ordinary files in an `assets/` folder next to the note and linked with a relative
//! `![](assets/name.png)`, so the note stays portable Markdown (Obsidian, GitHub, any editor shows it).
use crate::fsio::{self, app_path, TMP_DIR};
use crate::{CoreError, Result, Workspace};

pub const ASSET_DIR: &str = "assets";
pub const MAX_ASSET_BYTES: usize = 25 * 1024 * 1024;
const IMAGE_EXT: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp"];

impl Workspace {
    /// Save image bytes for the note at `note_path` (workspace-relative). Returns the link target relative to the note.
    /// Never overwrites: a taken name gets " 2", " 3"... Only image extensions, at most 25 MB.
    pub fn asset_save(&self, note_path: &str, name: &str, bytes: &[u8]) -> Result<String> {
        let note = fsio::validate_rel_md(note_path)?;
        if bytes.is_empty() || bytes.len() > MAX_ASSET_BYTES {
            return Err(CoreError::InvalidInput(format!("ảnh phải nhỏ hơn {} MB", MAX_ASSET_BYTES / 1024 / 1024)));
        }
        let (stem, ext) = split_name(name);
        if !IMAGE_EXT.contains(&ext.as_str()) {
            return Err(CoreError::InvalidInput(format!("không hỗ trợ định dạng .{ext}")));
        }
        let note_dir = note.rsplit_once('/').map_or("", |(d, _)| d);
        let rel_dir = if note_dir.is_empty() { ASSET_DIR.to_string() } else { format!("{note_dir}/{ASSET_DIR}") };
        let dir = self.root.join(&rel_dir);
        std::fs::create_dir_all(&dir)?;
        // a symlinked folder must not lead the write outside the workspace
        if !dir.canonicalize()?.starts_with(self.root.canonicalize()?) {
            return Err(CoreError::InvalidPath(rel_dir));
        }
        let file = (1..)
            .map(|n| if n == 1 { format!("{stem}.{ext}") } else { format!("{stem}-{n}.{ext}") })
            .find(|f| !dir.join(f).exists())
            .expect("unbounded range");
        fsio::atomic_write(&dir.join(&file), bytes, &app_path(&self.root, TMP_DIR))?;
        Ok(format!("{ASSET_DIR}/{file}"))
    }
}

/// Safe file stem (letters, digits, '-', '_'; anything else becomes '-') and lower-case extension.
fn split_name(name: &str) -> (String, String) {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let (stem, ext) = base.rsplit_once('.').unwrap_or((base, ""));
    let mut s: String = stem.chars().map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '-' }).collect();
    while s.contains("--") {
        s = s.replace("--", "-");
    }
    let s = s.trim_matches('-').chars().take(60).collect::<String>();
    (if s.is_empty() { "anh".into() } else { s }, ext.to_ascii_lowercase())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::temp_ws;

    #[test]
    fn saves_next_to_the_note_without_overwriting() {
        let (_t, ws) = temp_ws();
        assert_eq!(ws.asset_save("Dự án/Kế hoạch.md", "Ảnh chụp màn hình 10:32.PNG", b"a").unwrap(), "assets/Ảnh-chụp-màn-hình-10-32.png");
        assert_eq!(ws.asset_save("Dự án/Kế hoạch.md", "Ảnh chụp màn hình 10:32.png", b"b").unwrap(), "assets/Ảnh-chụp-màn-hình-10-32-2.png");
        assert_eq!(std::fs::read(ws.root().join("Dự án/assets/Ảnh-chụp-màn-hình-10-32.png")).unwrap(), b"a");
        assert_eq!(ws.asset_save("root.md", "../../x.jpg", b"c").unwrap(), "assets/x.jpg");
        assert!(ws.root().join("assets/x.jpg").exists());
        assert_eq!(ws.asset_save("a.md", "....png", b"c").unwrap(), "assets/anh.png");
    }

    #[test]
    fn rejects_bad_input() {
        let (_t, ws) = temp_ws();
        assert!(matches!(ws.asset_save("a.md", "x.svg", b"<svg/>"), Err(CoreError::InvalidInput(_))));
        assert!(matches!(ws.asset_save("a.md", "x.png", b""), Err(CoreError::InvalidInput(_))));
        assert!(matches!(ws.asset_save("a.md", "x.png", &vec![0; MAX_ASSET_BYTES + 1]), Err(CoreError::InvalidInput(_))));
        assert!(matches!(ws.asset_save("../a.md", "x.png", b"1"), Err(CoreError::InvalidPath(_))));
    }
}
