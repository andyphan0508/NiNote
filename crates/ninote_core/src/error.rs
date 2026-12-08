use serde::ser::SerializeStruct;

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error("chưa mở workspace")]
    NoWorkspace,
    #[error("không tìm thấy: {0}")]
    NotFound(String),
    #[error("đã tồn tại: {0}")]
    AlreadyExists(String),
    #[error("đường dẫn không hợp lệ: {0}")]
    InvalidPath(String),
    #[error("dữ liệu không hợp lệ: {0}")]
    InvalidInput(String),
    #[error("file đã thay đổi trên đĩa")]
    Conflict { disk_hash: Option<String> }, // None = file đã bị xoá
    #[error("file không phải UTF-8")]
    NotUtf8,
    #[error("không tương thích: {0}")]
    Incompatible(String),
    #[error("backup hỏng: {0}")]
    BackupCorrupt(String),
    #[error("lỗi IO: {0}")]
    Io(#[from] std::io::Error),
    #[error("lỗi DB: {0}")]
    Db(#[from] rusqlite::Error),
}

pub type Result<T> = std::result::Result<T, CoreError>;

impl CoreError {
    /// "no_workspace" | "not_found" | "already_exists" | "invalid_path" | "invalid_input" | "conflict"
    /// | "not_utf8" | "incompatible" | "backup_corrupt" | "io" | "db"
    pub fn code(&self) -> &'static str {
        match self {
            Self::NoWorkspace => "no_workspace",
            Self::NotFound(_) => "not_found",
            Self::AlreadyExists(_) => "already_exists",
            Self::InvalidPath(_) => "invalid_path",
            Self::InvalidInput(_) => "invalid_input",
            Self::Conflict { .. } => "conflict",
            Self::NotUtf8 => "not_utf8",
            Self::Incompatible(_) => "incompatible",
            Self::BackupCorrupt(_) => "backup_corrupt",
            Self::Io(_) => "io",
            Self::Db(_) => "db",
        }
    }
}

/// Wire format (Tauri reject value): {"code": "...", "message": "<Display>", "diskHash": string|null}
impl serde::Serialize for CoreError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        let mut st = s.serialize_struct("CoreError", 3)?;
        st.serialize_field("code", self.code())?;
        st.serialize_field("message", &self.to_string())?;
        let disk_hash = match self {
            Self::Conflict { disk_hash } => disk_hash.as_deref(),
            _ => None,
        };
        st.serialize_field("diskHash", &disk_hash)?;
        st.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serialize_shape() {
        let v = serde_json::to_value(CoreError::Conflict { disk_hash: Some("h".into()) }).unwrap();
        assert_eq!(
            v,
            serde_json::json!({"code":"conflict","message":"file đã thay đổi trên đĩa","diskHash":"h"})
        );
        let v = serde_json::to_value(CoreError::NotFound("x".into())).unwrap();
        assert_eq!(v["code"], "not_found");
        assert!(v["diskHash"].is_null());
        assert!(v.as_object().unwrap().contains_key("diskHash"));
    }
}
