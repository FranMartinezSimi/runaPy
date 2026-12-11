use crate::AppState;
use std::path::PathBuf;
use tauri::{AppHandle, State};

#[tauri::command]
pub fn pty_spawn(
    app: AppHandle,
    state: State<'_, AppState>,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
) -> Result<(), String> {
    let dir = match cwd {
        Some(c) if !c.trim().is_empty() => PathBuf::from(c),
        _ => state
            .workspace_dir
            .lock()
            .map_err(|e| e.to_string())?
            .clone(),
    };
    state.pty.spawn(app, cols, rows, &dir)
}

#[tauri::command]
pub fn pty_write(state: State<'_, AppState>, data: String) -> Result<(), String> {
    state.pty.write(&data)
}

#[tauri::command]
pub fn pty_resize(state: State<'_, AppState>, cols: u16, rows: u16) -> Result<(), String> {
    state.pty.resize(cols, rows)
}

#[tauri::command]
pub fn pty_kill(state: State<'_, AppState>) {
    state.pty.kill();
}
