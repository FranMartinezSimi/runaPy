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
pub fn read_text_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn parse_document_text(raw: String) -> DocumentFile {
    parse_document(&raw)
}

#[tauri::command]
pub fn serialize_document_text(doc: DocumentFile) -> String {
    serialize_document(&doc)
}

#[tauri::command]
pub fn list_system_monospace_fonts() -> Vec<String> {
    let mut found: Vec<String> = vec![
        "JetBrains Mono".to_string(),
        "SF Mono".to_string(),
        "Fira Code".to_string(),
        "Cascadia Code".to_string(),
        "Menlo".to_string(),
        "Consolas".to_string(),
    ];

    let keywords = [
        "mono",
        "code",
        "nerd",
        "meslo",
        "hack",
        "iosevka",
        "inconsolata",
        "consolas",
        "menlo",
        "courier",
        "geist",
        "berkeley",
        "jetbrains",
        "fira",
        "cascadia",
        "victor",
        "sourcecode",
    ];

    let mut dirs: Vec<PathBuf> = Vec::new();
    #[cfg(target_os = "macos")]
    {
        dirs.push(PathBuf::from("/Library/Fonts"));
        dirs.push(PathBuf::from("/System/Library/Fonts"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(home).join("Library/Fonts"));
        }
    }
    #[cfg(target_os = "linux")]
    {
        dirs.push(PathBuf::from("/usr/share/fonts"));
        dirs.push(PathBuf::from("/usr/local/share/fonts"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(&home).join(".local/share/fonts"));
            dirs.push(PathBuf::from(&home).join(".fonts"));
        }
    }
    #[cfg(windows)]
    {
        dirs.push(PathBuf::from(r"C:\Windows\Fonts"));
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            dirs.push(PathBuf::from(local).join(r"Microsoft\Windows\Fonts"));
        }
    }

    let mut seen: std::collections::HashSet<String> =
        found.iter().map(|s| s.to_lowercase()).collect();

    for dir in dirs {
        if let Ok(entries) = std::fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                if !matches!(ext.as_str(), "ttf" | "otf" | "ttc") {
                    continue;
                }
                let stem = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("")
                    .trim();
                let lower = stem.to_lowercase();
                if !keywords.iter().any(|kw| lower.contains(kw)) {
                    continue;
                }
                // Strip common weight/style suffixes to get clean family name
                let family = stem
                    .split('-')
                    .next()
                    .unwrap_or(stem)
                    .replace("Regular", "")
                    .replace("Bold", "")
                    .replace("Italic", "")
                    .replace("Medium", "")
                    .replace("Light", "")
                    .replace("NerdFontMono", " Nerd Font Mono")
                    .replace("NerdFont", " Nerd Font")
                    .trim()
                    .to_string();
                if family.len() >= 3 && seen.insert(family.to_lowercase()) {
                    found.push(family);
                }
            }
        }
    }

    found.sort_by_key(|a| a.to_lowercase());
    found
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

    #[test]
    fn parse_and_serialize_document_text_roundtrip() {
        let source = "# %%\nx = 42\n# %% [md]\n# Hello Runa\n";
        let doc = parse_document_text(source.to_string());
        assert_eq!(doc.cells.len(), 2);
        assert_eq!(doc.cells[0].cell_type, crate::format::CellType::Py);
        assert_eq!(doc.cells[1].cell_type, crate::format::CellType::Md);

        let serialized = serialize_document_text(doc);
        let reparsed = parse_document_text(serialized);
        assert_eq!(reparsed.cells.len(), 2);
        assert_eq!(reparsed.cells[0].content.trim(), "x = 42");
        assert_eq!(reparsed.cells[1].content.trim(), "Hello Runa");
    }

    #[test]
    fn list_system_monospace_fonts_returns_curated_defaults() {
        let fonts = list_system_monospace_fonts();
        assert!(!fonts.is_empty());
        assert!(fonts.iter().any(|f| f == "JetBrains Mono"));
    }
}
