mod ai;
mod commands;
mod session;

use commands::*;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(session::AppState::default())
        .invoke_handler(tauri::generate_handler![
            workspace_create,
            workspace_open,
            workspace_close,
            workspace_current,
            workspace_recent,
            workspace_preview,
            doc_list,
            doc_read,
            doc_create,
            doc_save,
            doc_rename,
            doc_delete,
            doc_reindex,
            search,
            project_list,
            project_create,
            project_update,
            project_delete,
            task_list,
            task_create,
            task_update,
            task_delete,
            collection_list,
            collection_create,
            collection_rename,
            collection_delete,
            collection_add_doc,
            collection_remove_doc,
            collection_docs,
            recovery_list,
            recovery_read,
            recovery_discard,
            recovery_save,
            backup_create,
            backup_list,
            backup_restore,
            doc_recent,
            doc_graph,
            doc_backlinks,
            doc_folder,
            doc_heads,
            asset_save,
            folder_list,
            folder_create,
            folder_rename,
            folder_delete,
            project_scan,
            code_suggest,
            ai_models,
            ai_chat,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
