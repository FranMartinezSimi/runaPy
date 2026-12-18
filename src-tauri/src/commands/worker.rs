use crate::normalize::{normalize_cell_result, normalize_vars_result};
use crate::worker::{WorkerStatus, WorkerSupervisor};
use crate::AppState;
use serde_json::{json, Value};
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, State};

#[tauri::command]
pub async fn start_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.start().await
}

#[tauri::command]
pub async fn get_worker_status(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    Ok(state.worker.status().await)
}

#[tauri::command]
pub async fn get_worker_rss(state: State<'_, AppState>) -> Result<f64, String> {
    Ok(state.worker.status().await.rss_mb)
}

#[tauri::command]
pub async fn run_sql(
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
pub async fn run_python(
    app: AppHandle,
    state: State<'_, AppState>,
    code: String,
    cell_id: Option<String>,
    debug: Option<bool>,
) -> Result<Value, String> {
    let raw = state
        .worker
        .rpc_streaming(
            "run_python",
            json!({
                "code": code,
                "cell_id": cell_id,
                "debug": debug.unwrap_or(false),
            }),
            |method, params| match method {
                "worker/output" => {
                    let _ = app.emit("worker-output", params);
                }
                "debug/stopped" => {
                    let _ = app.emit("debug-stopped", params);
                }
                "debug/continued" => {
                    let _ = app.emit("debug-continued", params);
                }
                _ => {}
            },
        )
        .await?;
    Ok(normalize_cell_result(raw))
}

#[tauri::command]
pub async fn debug_set_breakpoints(
    state: State<'_, AppState>,
    source_id: String,
    lines: Vec<u32>,
) -> Result<Value, String> {
    state
        .worker
        .rpc(
            "debug_set_breakpoints",
            json!({ "source_id": source_id, "lines": lines }),
        )
        .await
}

#[tauri::command]
pub async fn debug_command(
    state: State<'_, AppState>,
    action: String,
    expr: Option<String>,
) -> Result<Value, String> {
    state
        .worker
        .rpc("debug_command", json!({ "action": action, "expr": expr }))
        .await
}

#[tauri::command]
pub async fn debug_state(state: State<'_, AppState>) -> Result<Value, String> {
    state.worker.rpc("debug_state", json!({})).await
}

#[tauri::command]
pub async fn fetch_rows(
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
pub async fn list_vars(state: State<'_, AppState>) -> Result<Value, String> {
    let raw = state.worker.rpc("list_vars", json!({})).await?;
    Ok(normalize_vars_result(raw))
}

#[tauri::command]
pub async fn complete_python(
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
pub async fn lint_python(
    state: State<'_, AppState>,
    code: String,
    strict: bool,
    known_symbols: Option<Vec<String>>,
) -> Result<Value, String> {
    state
        .worker
        .rpc(
            "lint",
            json!({
                "code": code,
                "strict": strict,
                "known_symbols": known_symbols.unwrap_or_default()
            }),
        )
        .await
}

#[tauri::command]
pub async fn hover_python(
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
pub async fn format_python(state: State<'_, AppState>, code: String) -> Result<Value, String> {
    state
        .worker
        .rpc("format_python", json!({ "code": code }))
        .await
}

#[tauri::command]
pub async fn cancel_execution(state: State<'_, AppState>) -> Result<(), String> {
    state.worker.cancel().await
}

#[tauri::command]
pub async fn force_kill_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.kill().await;
    state.worker.start().await
}

#[tauri::command]
pub async fn reset_worker_memory(state: State<'_, AppState>) -> Result<(), String> {
    let _ = state.worker.rpc("reset", json!({})).await;
    Ok(())
}

#[tauri::command]
pub async fn switch_python_version(
    state: State<'_, AppState>,
    python_version: String,
) -> Result<WorkerStatus, String> {
    state.worker.switch_python_version(python_version).await
}

#[tauri::command]
pub async fn restart_worker(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.kill().await;
    state.worker.start().await
}

#[tauri::command]
pub async fn install_package(state: State<'_, AppState>, package: String) -> Result<String, String> {
    state.worker.install_package(&package).await
}

#[tauri::command]
pub async fn init_project_env(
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
pub async fn use_base_env(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    state.worker.use_base_env().await
}

#[tauri::command]
pub async fn bootstrap_existing_venv(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    let dir = {
        let guard = state.workspace_dir.lock().map_err(|e| e.to_string())?;
        guard.clone()
    };
    state.worker.bootstrap_existing_venv(dir).await
}

#[tauri::command]
pub fn check_project_env(state: State<'_, AppState>, dir: Option<String>) -> Result<Value, String> {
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
pub async fn attach_db(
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
pub async fn detach_db(state: State<'_, AppState>, alias: String) -> Result<Value, String> {
    state
        .worker
        .rpc("detach_db", json!({ "alias": alias }))
        .await
}

#[tauri::command]
pub async fn list_connections(state: State<'_, AppState>) -> Result<Value, String> {
    state.worker.rpc("list_connections", json!({})).await
}

#[tauri::command]
pub fn check_uv_status() -> Value {
    let path = crate::env::resolve_uv();
    let version = crate::env::check_uv_version();
    json!({
        "installed": version.is_some(),
        "version": version,
        "path": path,
    })
}

#[tauri::command]
pub async fn install_uv(state: State<'_, AppState>) -> Result<WorkerStatus, String> {
    let _version = crate::env::install_uv_bootstrap().await?;
    state.worker.start().await
}
