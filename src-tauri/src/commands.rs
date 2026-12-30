use crate::session::{registry_path, AppState};
use ninote_core::*;
use std::path::Path;
use tauri::{AppHandle, State};

type St<'a> = State<'a, AppState>;
type R<T> = std::result::Result<T, CoreError>;

#[tauri::command]
pub async fn workspace_create(app: AppHandle, state: St<'_>, path: String) -> R<WorkspaceInfo> {
    state.open(&app, Workspace::create(Path::new(&path))?)
}
#[tauri::command]
pub async fn workspace_open(app: AppHandle, state: St<'_>, path: String) -> R<WorkspaceInfo> {
    state.open(&app, Workspace::open(Path::new(&path))?)
}
#[tauri::command]
pub async fn workspace_close(state: St<'_>) -> R<()> {
    state.close();
    Ok(())
}
#[tauri::command]
pub async fn workspace_current(state: St<'_>) -> R<Option<WorkspaceInfo>> {
    Ok(state.current())
}
#[tauri::command]
pub async fn workspace_recent(app: AppHandle) -> R<Vec<RecentWorkspace>> {
    Ok(workspace::recent_load(&registry_path(&app)))
}

#[tauri::command]
pub async fn workspace_preview(path: String) -> R<usize> {
    workspace::markdown_count(Path::new(&path))
}

#[tauri::command]
pub async fn doc_list(state: St<'_>) -> R<Vec<DocMeta>> {
    state.with_ws(|w| w.doc_list())
}
#[tauri::command]
pub async fn doc_read(state: St<'_>, id: i64) -> R<DocContent> {
    state.with_ws(|w| w.doc_read(id))
}
#[tauri::command]
pub async fn doc_create(state: St<'_>, path: String, content: String) -> R<DocMeta> {
    state.with_ws(|w| w.doc_create(&path, &content))
}
#[tauri::command]
pub async fn doc_save(state: St<'_>, id: i64, content: String, base_hash: Option<String>) -> R<SaveResult> {
    state.with_ws(|w| w.doc_save(id, &content, base_hash.as_deref()))
}
#[tauri::command]
pub async fn doc_rename(state: St<'_>, id: i64, new_path: String) -> R<DocMeta> {
    state.with_ws(|w| w.doc_rename(id, &new_path))
}
#[tauri::command]
pub async fn doc_delete(state: St<'_>, id: i64) -> R<()> {
    state.with_ws(|w| w.doc_delete(id))
}
#[tauri::command]
pub async fn doc_recent(state: St<'_>, limit: u32) -> R<Vec<DocCard>> {
    state.with_ws(|w| w.doc_recent(limit))
}
#[tauri::command]
pub async fn doc_graph(state: St<'_>) -> R<DocGraph> {
    state.with_ws(|w| w.doc_graph())
}
#[tauri::command]
pub async fn doc_backlinks(state: St<'_>, id: i64) -> R<Vec<DocCard>> {
    state.with_ws(|w| w.doc_backlinks(id))
}
#[tauri::command]
pub async fn doc_folder(state: St<'_>, folder: String) -> R<Vec<DocRow>> {
    state.with_ws(|w| w.doc_folder(&folder))
}
/// Raw body = the image bytes; headers `x-note` (note path) and `x-name` (file name), percent-encoded (headers are ASCII).
#[tauri::command]
pub async fn asset_save(state: St<'_>, request: tauri::ipc::Request<'_>) -> R<String> {
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(pct_decode).unwrap_or_default();
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(CoreError::InvalidInput("thiếu dữ liệu ảnh".into()));
    };
    state.with_ws(|w| w.asset_save(&header("x-note"), &header("x-name"), bytes))
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match (b[i], b.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(std::str::from_utf8(h).ok()?, 16).ok())) {
            (b'%', Some(v)) => {
                out.push(v);
                i += 3;
            }
            (c, _) => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
pub async fn doc_heads(state: St<'_>) -> R<Vec<DocRow>> {
    state.with_ws(|w| w.doc_heads())
}
#[tauri::command]
pub async fn doc_reindex(state: St<'_>) -> R<ChangeSet> {
    state.with_ws(|w| w.reconcile_all())
}

#[tauri::command]
pub async fn search(state: St<'_>, query: String, limit: u32) -> R<Vec<SearchHit>> {
    state.with_ws(|w| w.search(&query, limit))
}

#[tauri::command]
pub async fn project_list(state: St<'_>) -> R<Vec<Project>> {
    state.with_ws(|w| w.project_list())
}
#[tauri::command]
pub async fn project_create(state: St<'_>, name: String, description: Option<String>) -> R<Project> {
    state.with_ws(|w| w.project_create(&name, description.as_deref().unwrap_or("")))
}
#[tauri::command]
pub async fn project_update(state: St<'_>, id: i64, update: ProjectUpdate) -> R<Project> {
    state.with_ws(|w| w.project_update(id, &update))
}
#[tauri::command]
pub async fn project_delete(state: St<'_>, id: i64) -> R<()> {
    state.with_ws(|w| w.project_delete(id))
}

#[tauri::command]
pub async fn task_list(state: St<'_>, filter: TaskFilter) -> R<Vec<Task>> {
    state.with_ws(|w| w.task_list(&filter))
}
#[tauri::command]
pub async fn task_create(state: St<'_>, input: TaskInput) -> R<Task> {
    state.with_ws(|w| w.task_create(&input))
}
#[tauri::command]
pub async fn task_update(state: St<'_>, id: i64, update: TaskUpdate) -> R<Task> {
    state.with_ws(|w| w.task_update(id, &update))
}
#[tauri::command]
pub async fn task_delete(state: St<'_>, id: i64) -> R<()> {
    state.with_ws(|w| w.task_delete(id))
}

#[tauri::command]
pub async fn collection_list(state: St<'_>) -> R<Vec<Collection>> {
    state.with_ws(|w| w.collection_list())
}
#[tauri::command]
pub async fn collection_create(state: St<'_>, name: String) -> R<Collection> {
    state.with_ws(|w| w.collection_create(&name))
}
#[tauri::command]
pub async fn collection_rename(state: St<'_>, id: i64, name: String) -> R<Collection> {
    state.with_ws(|w| w.collection_rename(id, &name))
}
#[tauri::command]
pub async fn collection_delete(state: St<'_>, id: i64) -> R<()> {
    state.with_ws(|w| w.collection_delete(id))
}
#[tauri::command]
pub async fn collection_add_doc(state: St<'_>, collection_id: i64, doc_id: i64) -> R<()> {
    state.with_ws(|w| w.collection_add_doc(collection_id, doc_id))
}
#[tauri::command]
pub async fn collection_remove_doc(state: St<'_>, collection_id: i64, doc_id: i64) -> R<()> {
    state.with_ws(|w| w.collection_remove_doc(collection_id, doc_id))
}
#[tauri::command]
pub async fn collection_docs(state: St<'_>, collection_id: i64) -> R<Vec<DocMeta>> {
    state.with_ws(|w| w.collection_docs(collection_id))
}

#[tauri::command]
pub async fn recovery_list(state: St<'_>) -> R<Vec<RecoveryEntry>> {
    recovery::list(&state.root()?)
}
#[tauri::command]
pub async fn recovery_read(state: St<'_>, id: String) -> R<String> {
    recovery::read(&state.root()?, &id)
}
#[tauri::command]
pub async fn recovery_discard(state: St<'_>, id: String) -> R<()> {
    recovery::discard(&state.root()?, &id)
}
#[tauri::command]
pub async fn recovery_save(state: St<'_>, doc_path: String, content: String) -> R<RecoveryEntry> {
    recovery::stash(&state.root()?, None, &doc_path, RecoveryKind::Unsaved, content.as_bytes())
}

#[tauri::command]
pub async fn backup_create(state: St<'_>, dest_dir: Option<String>) -> R<BackupInfo> {
    backup::create(&state.root()?, dest_dir.as_deref().map(Path::new))
}
#[tauri::command]
pub async fn backup_list(state: St<'_>) -> R<Vec<BackupInfo>> {
    backup::list(&state.root()?)
}
/// ARCHITECTURE §9: close -> restore -> ALWAYS reopen (even if restore failed) -> report/error.
#[tauri::command]
pub async fn backup_restore(app: AppHandle, state: St<'_>, backup_path: String) -> R<RestoreReport> {
    let root = state.root()?;
    state.close();
    let restored = backup::restore(&root, Path::new(&backup_path));
    let reopened = Workspace::open(&root).and_then(|w| state.open(&app, w));
    let report = restored?;
    reopened?;
    Ok(report)
}

#[tauri::command]
pub async fn folder_list(state: St<'_>) -> R<Vec<String>> {
    state.with_ws(|w| w.folder_list())
}
#[tauri::command]
pub async fn folder_create(state: St<'_>, path: String) -> R<()> {
    state.with_ws(|w| w.folder_create(&path))
}
#[tauri::command]
pub async fn folder_rename(state: St<'_>, from: String, to: String) -> R<()> {
    state.with_ws(|w| w.folder_rename(&from, &to))
}
#[tauri::command]
pub async fn folder_delete(state: St<'_>, path: String) -> R<()> {
    state.with_ws(|w| w.folder_delete(&path))
}
#[tauri::command]
pub async fn project_scan(state: St<'_>) -> R<usize> {
    state.with_ws(|w| w.projects_scan())
}

/// files of a linked source folder that match a note (read-only; walks off the async runtime)
#[tauri::command]
pub async fn code_suggest(repo: String, query: String) -> R<Vec<code::CodeHit>> {
    tauri::async_runtime::spawn_blocking(move || code::suggest(Path::new(&repo), &query, 30))
        .await
        .map_err(|e| CoreError::InvalidInput(e.to_string()))?
}

/// models offered by the local AI server (Ollama, LM Studio…) at `url`
#[tauri::command]
pub async fn ai_models(url: String) -> R<Vec<String>> {
    tauri::async_runtime::spawn_blocking(move || crate::ai::models(&url))
        .await
        .map_err(|e| CoreError::InvalidInput(e.to_string()))?
}

/// one prompt to the local AI server; the reply text
#[tauri::command]
pub async fn ai_chat(url: String, model: String, system: String, prompt: String) -> R<String> {
    tauri::async_runtime::spawn_blocking(move || crate::ai::chat(&url, &model, &system, &prompt))
        .await
        .map_err(|e| CoreError::InvalidInput(e.to_string()))?
}
