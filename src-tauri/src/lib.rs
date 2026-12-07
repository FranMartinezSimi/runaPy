mod env;
mod format;
mod menu;
mod normalize;
mod pty;
mod worker;

use env::resolve_worker_dir_with_bundle;
use format::{export_ipynb, import_ipynb, parse_document, serialize_document, DocumentFile};
use menu::setup_app_menu;
use normalize::{normalize_cell_result, normalize_vars_result};
use pty::PtyManager;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager, State};
use worker::{WorkerStatus, WorkerSupervisor};

pub struct AppState {
    pub worker: Arc<WorkerSupervisor>,
    pub workspace_dir: Mutex<PathBuf>,
    pub pty: PtyManager,
}

#[tauri::command]
async fn start_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.start().await
}

#[tauri::command]
async fn get_worker_status(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    Ok(state.worker.status().await)
}

#[tauri::command]
async fn get_worker_rss(state: State<'_, AppState>) -> Result<f64, String> {
    Ok(state.worker.status().await.rss_mb)
}

#[tauri::command]
async fn run_sql(
    state: State<'_, AppState>,
    sql: String,
    out_var: String,
    sample_limit: Option<u64>,
    output_format: Option<String>,
) -> Result<Value, String> {
    let raw = state
        .worker
        .rpc(
            "run_sql",
            json!({
                "sql": sql,
                "out_var": out_var,
                "sample_limit": sample_limit,
                "output_format": output_format.unwrap_or_else(|| "pandas".to_string()),
            }),
        )
        .await?;
    Ok(normalize_cell_result(raw))
}

#[tauri::command]
async fn run_python(state: State<'_, AppState>, code: String) -> Result<Value, String> {
    let raw = state.worker.rpc("run_python", json!({ "code": code })).await?;
    Ok(normalize_cell_result(raw))
}

#[tauri::command]
async fn fetch_rows(
    state: State<'_, AppState>,
    var_name: String,
    offset: u64,
    limit: u64,
    sort_by: Option<String>,
    sort_dir: Option<String>,
) -> Result<Value, String> {
    state
        .worker
        .rpc(
            "fetch_rows",
            json!({
                "var_name": var_name,
                "offset": offset,
                "limit": limit,
                "sort_by": sort_by,
                "sort_dir": sort_dir,
            }),
        )
        .await
}

#[tauri::command]
async fn list_vars(state: State<'_, AppState>) -> Result<Value, String> {
    let raw = state.worker.rpc("list_vars", json!({})).await?;
    Ok(normalize_vars_result(raw))
}

#[tauri::command]
async fn complete_python(
    state: State<'_, AppState>,
    code: String,
    line: u32,
    col: u32,
) -> Result<Value, String> {
    state
        .worker
        .rpc("complete", json!({ "code": code, "line": line, "col": col }))
        .await
}

#[tauri::command]
async fn lint_python(
    state: State<'_, AppState>,
    code: String,
    strict: bool,
) -> Result<Value, String> {
    state
        .worker
        .rpc("lint", json!({ "code": code, "strict": strict }))
        .await
}

#[tauri::command]
async fn hover_python(
    state: State<'_, AppState>,
    code: String,
    line: u32,
    col: u32,
) -> Result<Value, String> {
    state
        .worker
        .rpc("hover", json!({ "code": code, "line": line, "col": col }))
        .await
}

#[tauri::command]
async fn format_python(state: State<'_, AppState>, code: String) -> Result<Value, String> {
    state
        .worker
        .rpc("format_python", json!({ "code": code }))
        .await
}

#[tauri::command]
async fn cancel_execution(state: State<'_, AppState>) -> Result<(), String> {
    state.worker.cancel().await
}

#[tauri::command]
async fn force_kill_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.kill().await;
    state.worker.start().await
}

#[tauri::command]
async fn reset_worker_memory(state: State<'_, AppState>) -> Result<(), String> {
    let _ = state.worker.rpc("reset", json!({})).await;
    Ok(())
}

#[tauri::command]
async fn switch_python_version(
    state: State<'_, AppState>,
    python_version: String,
) -> Result<WorkerStatus, String> {
    state.worker.switch_python_version(python_version).await
}

#[tauri::command]
async fn restart_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.kill().await;
    state.worker.start().await
}

#[tauri::command]
async fn install_package(state: State<'_, AppState>, package: String) -> Result<String, String> {
    state.worker.install_package(&package).await
}

#[tauri::command]
fn load_document(path: String) -> Result<DocumentFile, String> {
    let raw = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    if path.to_lowercase().ends_with(".ipynb") {
        import_ipynb(&raw)
    } else {
        Ok(parse_document(&raw))
    }
}

#[tauri::command]
fn save_document(path: String, doc: DocumentFile) -> Result<(), String> {
    let text = if path.to_lowercase().ends_with(".ipynb") {
        export_ipynb(&doc)
    } else {
        serialize_document(&doc)
    };
    std::fs::write(&path, text).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_workspace_dir(state: State<'_, AppState>) -> Result<String, String> {
    let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
    Ok(guard.to_string_lossy().to_string())
}

#[tauri::command]
async fn set_workspace_dir(
    state: State<'_, AppState>,
    dir: String,
) -> Result<Vec<Value>, String> {
    let p = PathBuf::from(&dir);
    if !p.is_dir() {
        return Err(format!("No es una carpeta válida: {}", dir));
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
async fn init_project_env(
    state: State<'_, AppState>,
    python_version: Option<String>,
) -> Result<WorkerStatus, String> {
    let dir = {
        let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
        guard.clone()
    };
    state.worker.init_project_env(dir, python_version).await
}

#[tauri::command]
async fn use_base_env(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.use_base_env().await
}

#[tauri::command]
async fn bootstrap_existing_venv(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    let dir = {
        let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
        guard.clone()
    };
    state.worker.bootstrap_existing_venv(dir).await
}

#[tauri::command]
fn check_project_env(state: State<'_, AppState>, dir: Option<String>) -> Result<Value, String> {
    let p = match dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => state.workspace_dir.lock().map_err(|e| e.to_string())?.clone(),
    };
    let venv_py = WorkerSupervisor::find_existing_venv_python(&p);
    let has_venv = venv_py.is_some();
    let venv_ready = venv_py
        .as_ref()
        .map(|py| WorkerSupervisor::venv_has_worker_deps(py))
        .unwrap_or(false);
    let has_pyproject = p.join("pyproject.toml").is_file();
    Ok(json!({
        "dir": p.to_string_lossy(),
        "has_venv": has_venv,
        "venv_ready": venv_ready,
        "has_pyproject": has_pyproject,
    }))
}

#[tauri::command]
async fn attach_db(
    state: State<'_, AppState>,
    alias: String,
    db_type: String,
    conn_str: String,
    read_only: bool,
) -> Result<Value, String> {
    state
        .worker
        .rpc(
            "attach_db",
            json!({
                "alias": alias,
                "db_type": db_type,
                "conn_str": conn_str,
                "read_only": read_only,
            }),
        )
        .await
}

#[tauri::command]
async fn detach_db(state: State<'_, AppState>, alias: String) -> Result<Value, String> {
    state
        .worker
        .rpc("detach_db", json!({ "alias": alias }))
        .await
}

#[tauri::command]
async fn list_connections(state: State<'_, AppState>) -> Result<Value, String> {
    state.worker.rpc("list_connections", json!({})).await
}

#[tauri::command]
fn list_workspace_files(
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
fn pty_spawn(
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
fn pty_write(state: State<'_, AppState>, data: String) -> Result<(), String> {
    state.pty.write(&data)
}

#[tauri::command]
fn pty_resize(state: State<'_, AppState>, cols: u16, rows: u16) -> Result<(), String> {
    state.pty.resize(cols, rows)
}

#[tauri::command]
fn pty_kill(state: State<'_, AppState>) {
    state.pty.kill();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let res_dir = app.path().resource_dir().ok();
            let data_dir = app.path().app_data_dir().ok();
            let worker_dir =
                resolve_worker_dir_with_bundle(res_dir.as_deref(), data_dir.as_deref());
            let workspace_dir = std::env::var("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|_| PathBuf::from("."));

            app.manage(AppState {
                worker: Arc::new(WorkerSupervisor::new(worker_dir)),
                workspace_dir: Mutex::new(workspace_dir),
                pty: PtyManager::new(),
            });

            setup_app_menu(app).map_err(Into::into)
        })
        .invoke_handler(tauri::generate_handler![
            start_worker,
            get_worker_status,
            get_worker_rss,
            run_sql,
            run_python,
            fetch_rows,
            list_vars,
            complete_python,
            lint_python,
            hover_python,
            format_python,
            cancel_execution,
            force_kill_worker,
            reset_worker_memory,
            switch_python_version,
            restart_worker,
            install_package,
            load_document,
            save_document,
            save_text_file,
            get_workspace_dir,
            set_workspace_dir,
            init_project_env,
            bootstrap_existing_venv,
            use_base_env,
            check_project_env,
            attach_db,
            detach_db,
            list_connections,
            list_workspace_files,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
