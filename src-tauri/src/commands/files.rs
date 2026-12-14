use crate::env::{
    create_workspace_file as fs_create_workspace_file,
    delete_workspace_file as fs_delete_workspace_file,
    rename_workspace_file as fs_rename_workspace_file,
};
use crate::format::{export_ipynb, import_ipynb, parse_document, serialize_document, DocumentFile};
use crate::worker::WorkerSupervisor;
use crate::AppState;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::State;

#[tauri::command]
pub fn load_document(path: String) -> Result<DocumentFile, String> {
    let raw = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    if path.to_lowercase().ends_with(".ipynb") {
        import_ipynb(&raw)
    } else {
        Ok(parse_document(&raw))
    }
}

#[tauri::command]
pub fn save_document(path: String, doc: DocumentFile) -> Result<(), String> {
    let text = if path.to_lowercase().ends_with(".ipynb") {
        export_ipynb(&doc)
    } else {
        serialize_document(&doc)
    };
    std::fs::write(&path, text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_file_mtime(path: String) -> Result<Option<u64>, String> {
    let p = Path::new(&path);
    match std::fs::metadata(p) {
        Ok(meta) => {
            let ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64);
            Ok(ms)
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn save_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_workspace_dir(state: State<'_, AppState>) -> Result<String, String> {
    let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
    Ok(guard.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn set_workspace_dir(
    state: State<'_, AppState>,
    dir: String,
) -> Result<Vec<Value>, String> {
    let p = PathBuf::from(&dir);
    if !p.is_dir() {
        return Err(format!("Not a valid directory: {}", dir));
    }
    {
        let mut guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
        *guard = p.clone();
    }
    state.worker.set_cwd(p.clone()).await;
    state.worker.maybe_use_project_env(&p).await;
    state.worker.set_cwd(p.clone()).await;
    Ok(WorkerSupervisor::list_workspace_files(&p))
}

#[tauri::command]
pub fn list_workspace_files(
    state: State<'_, AppState>,
    dir: Option<String>,
) -> Result<Vec<Value>, String> {
    if let Some(p) = dir.as_deref() {
        if !p.trim().is_empty() {
            return Ok(WorkerSupervisor::list_workspace_files(Path::new(p)));
        }
    }
    let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
    Ok(WorkerSupervisor::list_workspace_files(guard.as_path()))
}

#[tauri::command]
pub fn create_workspace_file(state: State<'_, AppState>, name: String) -> Result<String, String> {
    let dir = state
        .workspace_dir
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let created = fs_create_workspace_file(&dir, &name)?;
    Ok(created.to_string_lossy().to_string())
}

#[tauri::command]
pub fn rename_workspace_file(
    state: State<'_, AppState>,
    old_path: String,
    new_name: String,
) -> Result<String, String> {
    let dir = state
        .workspace_dir
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    let renamed = fs_rename_workspace_file(&dir, Path::new(&old_path), &new_name)?;
    Ok(renamed.to_string_lossy().to_string())
}

#[tauri::command]
pub fn delete_workspace_file(state: State<'_, AppState>, path: String) -> Result<(), String> {
    let dir = state
        .workspace_dir
        .lock()
        .map_err(|e| e.to_string())?
        .clone();
    fs_delete_workspace_file(&dir, Path::new(&path))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn get_file_mtime_returns_timestamp_and_none_for_missing() {
        let dir = std::env::temp_dir().join(format!(
            "runa_mtime_test_{}",
            uuid::Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("script.py");
        assert_eq!(get_file_mtime(file.to_string_lossy().to_string()).unwrap(), None);

        std::fs::write(&file, "x = 1\n").unwrap();
        let m1 = get_file_mtime(file.to_string_lossy().to_string()).unwrap();
        assert!(m1.is_some() && m1.unwrap() > 0);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
