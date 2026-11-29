mod format;
mod pty;
mod worker;

use format::{export_ipynb, import_ipynb, parse_document, serialize_document, DocumentFile};
use pty::PtyManager;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, State};
use worker::{WorkerStatus, WorkerSupervisor};

pub struct AppState {
    pub worker: Arc<WorkerSupervisor>,
    pub workspace_dir: Mutex<PathBuf>,
    pub pty: PtyManager,
}

/// Normalizes the Python worker's JSON-RPC cell result into the flat `CellResult`
/// contract expected by `src/types.ts` and `src/App.tsx`, while remaining compatible
/// if the worker already returns the flat format.
fn normalize_cell_result(raw: Value) -> Value {
    let Some(obj) = raw.as_object() else {
        return raw;
    };

    // If the worker already returned the flat CellResult contract (has `duration_ms`
    // and no nested `output`/`error` objects), pass it through directly.
    let has_nested_output = obj.get("output").map(|v| v.is_object()).unwrap_or(false);
    let has_nested_error = obj.get("error").map(|v| v.is_object()).unwrap_or(false);
    if obj.contains_key("duration_ms") && !has_nested_output && !has_nested_error {
        return raw;
    }

    let ok = obj.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    let duration_ms = obj
        .get("duration_ms")
        .or_else(|| obj.get("elapsed_ms"))
        .cloned()
        .unwrap_or_else(|| json!(0));
    let stdout = obj
        .get("stdout")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let stderr = obj
        .get("stderr")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut out = Map::new();
    out.insert("ok".into(), json!(ok));
    out.insert("duration_ms".into(), duration_ms);
    out.insert("stdout".into(), json!(stdout));
    out.insert("stderr".into(), json!(stderr));

    // Error details
    if let Some(err_obj) = obj.get("error").and_then(|v| v.as_object()) {
        if let Some(t) = err_obj.get("type") {
            out.insert("error_type".into(), t.clone());
        }
        if let Some(m) = err_obj.get("message") {
            out.insert("error_msg".into(), m.clone());
        }
        if let Some(tb) = err_obj.get("traceback") {
            out.insert("traceback".into(), tb.clone());
        }
    } else {
        for key in ["error_type", "error_msg", "traceback"] {
            if let Some(v) = obj.get(key) {
                out.insert(key.into(), v.clone());
            }
        }
    }

    let first_image = obj
        .get("image_png_base64")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| {
            obj.get("images")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        });

    if let Some(output_obj) = obj.get("output").and_then(|v| v.as_object()) {
        let output_kind = output_obj
            .get("kind")
            .and_then(|v| v.as_str())
            .unwrap_or("empty");

        // If matplotlib produced a figure and the trailing expression isn't a table,
        // display the chart image in the inspector.
        if output_kind != "table" {
            if let Some(img) = first_image {
                out.insert("kind".into(), json!("image"));
                out.insert("image_png_base64".into(), json!(img));
                return Value::Object(out);
            }
        }

        out.insert("kind".into(), json!(output_kind));
        if let Some(v) = output_obj.get("var_name") {
            if !v.is_null() {
                out.insert("var_name".into(), v.clone());
            }
        }

        match output_kind {
            "table" => {
                for key in ["total_rows", "columns", "rows", "memory_bytes"] {
                    if let Some(v) = output_obj.get(key) {
                        out.insert(key.into(), v.clone());
                    }
                }
                if let Some(sampled) = output_obj
                    .get("is_sampled")
                    .or_else(|| output_obj.get("sampled"))
                {
                    out.insert("is_sampled".into(), sampled.clone());
                }
                if let Some(full) = output_obj
                    .get("full_row_count")
                    .or_else(|| output_obj.get("total_unfiltered"))
                {
                    if !full.is_null() {
                        out.insert("full_row_count".into(), full.clone());
                    }
                }
            }
            "value" => {
                if let Some(r) = output_obj
                    .get("value_repr")
                    .or_else(|| output_obj.get("repr"))
                {
                    out.insert("value_repr".into(), r.clone());
                }
                if let Some(t) = output_obj
                    .get("value_type")
                    .or_else(|| output_obj.get("type_name"))
                {
                    out.insert("value_type".into(), t.clone());
                }
            }
            _ => {}
        }
    } else if let Some(img) = first_image {
        out.insert("kind".into(), json!("image"));
        out.insert("image_png_base64".into(), json!(img));
    } else {
        out.insert(
            "kind".into(),
            obj.get("kind").cloned().unwrap_or_else(|| json!("empty")),
        );
    }

    Value::Object(out)
}

/// Normalizes the Python worker's `list_vars` response into `{ vars: RuntimeVar[] }`.
fn normalize_vars_result(raw: Value) -> Value {
    let normalize_item = |item: &Value| -> Value {
        let Some(m) = item.as_object() else {
            return item.clone();
        };
        let name = m.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let dtype = m
            .get("dtype")
            .or_else(|| m.get("type"))
            .and_then(|v| v.as_str())
            .unwrap_or("unknown");
        let summary = m
            .get("summary")
            .or_else(|| m.get("shape"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let memory_bytes = m.get("memory_bytes").and_then(|v| v.as_u64()).unwrap_or(0);
        let is_tabular = m
            .get("is_tabular")
            .and_then(|v| v.as_bool())
            .unwrap_or_else(|| dtype.contains("DataFrame") || dtype.contains("Series"));
        let columns = m.get("columns").cloned().unwrap_or_else(|| json!([]));
        json!({
            "name": name,
            "dtype": dtype,
            "summary": summary,
            "memory_bytes": memory_bytes,
            "is_tabular": is_tabular,
            "columns": columns,
        })
    };

    if let Some(arr) = raw.as_array() {
        let mapped: Vec<Value> = arr.iter().map(normalize_item).collect();
        return json!({ "vars": mapped });
    }
    if let Some(arr) = raw.get("vars").and_then(|v| v.as_array()) {
        let mapped: Vec<Value> = arr.iter().map(normalize_item).collect();
        return json!({ "vars": mapped });
    }
    json!({ "vars": [] })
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

fn resolve_worker_dir() -> PathBuf {
    if let Ok(env_dir) = std::env::var("PYWORKBENCH_WORKER_DIR") {
        let p = PathBuf::from(env_dir);
        if p.join("main.py").exists() {
            return p;
        }
    }

    // Reliable dev resolution relative to src-tauri/Cargo.toml
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(project_root) = manifest_dir.parent() {
        let candidate = project_root.join("worker");
        if candidate.join("main.py").exists() {
            return candidate;
        }
    }

    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.join("worker").join("main.py").exists() {
        return cwd.join("worker");
    }
    if let Some(parent) = cwd.parent() {
        if parent.join("worker").join("main.py").exists() {
            return parent.join("worker");
        }
    }

    PathBuf::from("/Users/juanfranciscomartinezsimi/Desktop/python-ide/worker")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let worker_dir = resolve_worker_dir();
    let workspace_dir = worker_dir
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."));

    let state = AppState {
        worker: Arc::new(WorkerSupervisor::new(worker_dir)),
        workspace_dir: Mutex::new(workspace_dir),
        pty: PtyManager::new(),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            let app_menu = SubmenuBuilder::new(app, "Runa")
                .item(&PredefinedMenuItem::about(app, Some("Acerca de Runa"), None)?)
                .separator()
                .item(&PredefinedMenuItem::hide(app, Some("Ocultar Runa"))?)
                .item(&PredefinedMenuItem::hide_others(app, Some("Ocultar otros"))?)
                .item(&PredefinedMenuItem::show_all(app, Some("Mostrar todo"))?)
                .separator()
                .item(&PredefinedMenuItem::quit(app, Some("Salir de Runa"))?)
                .build()?;

            let new_doc = MenuItemBuilder::with_id("new", "Nuevo documento")
                .accelerator("CmdOrCtrl+N")
                .build(app)?;
            let open_folder = MenuItemBuilder::with_id("open_folder", "Abrir carpeta de proyecto...")
                .accelerator("CmdOrCtrl+Shift+O")
                .build(app)?;
            let open_file = MenuItemBuilder::with_id("open_file", "Abrir archivo (.py / .ipynb)...")
                .accelerator("CmdOrCtrl+O")
                .build(app)?;
            let save = MenuItemBuilder::with_id("save", "Guardar")
                .accelerator("CmdOrCtrl+S")
                .build(app)?;
            let save_as = MenuItemBuilder::with_id("save_as", "Guardar como...")
                .accelerator("CmdOrCtrl+Shift+S")
                .build(app)?;
            let export_ipynb_item =
                MenuItemBuilder::with_id("export_ipynb", "Exportar a Jupyter (.ipynb)...").build(app)?;
            let export_html_item =
                MenuItemBuilder::with_id("export_html", "Exportar informe HTML...").build(app)?;

            let file_menu = SubmenuBuilder::new(app, "Archivo")
                .item(&new_doc)
                .separator()
                .item(&open_folder)
                .item(&open_file)
                .separator()
                .item(&save)
                .item(&save_as)
                .separator()
                .item(&export_ipynb_item)
                .item(&export_html_item)
                .build()?;

            let edit_menu = SubmenuBuilder::new(app, "Edición")
                .item(&PredefinedMenuItem::undo(app, Some("Deshacer"))?)
                .item(&PredefinedMenuItem::redo(app, Some("Rehacer"))?)
                .separator()
                .item(&PredefinedMenuItem::cut(app, Some("Cortar"))?)
                .item(&PredefinedMenuItem::copy(app, Some("Copiar"))?)
                .item(&PredefinedMenuItem::paste(app, Some("Pegar"))?)
                .item(&PredefinedMenuItem::select_all(app, Some("Seleccionar todo"))?)
                .build()?;

            let toggle_sidebar =
                MenuItemBuilder::with_id("toggle_sidebar", "Mostrar / Ocultar panel lateral")
                    .accelerator("CmdOrCtrl+B")
                    .build(app)?;
            let toggle_terminal =
                MenuItemBuilder::with_id("toggle_terminal", "Mostrar / Ocultar terminal")
                    .accelerator("Ctrl+`")
                    .build(app)?;
            let view_code = MenuItemBuilder::with_id("view_code", "Solo Código").build(app)?;
            let view_both = MenuItemBuilder::with_id("view_both", "Código + Resultado").build(app)?;
            let view_result = MenuItemBuilder::with_id("view_result", "Solo Resultado").build(app)?;

            let view_menu = SubmenuBuilder::new(app, "Ver")
                .item(&toggle_sidebar)
                .item(&toggle_terminal)
                .separator()
                .item(&view_code)
                .item(&view_both)
                .item(&view_result)
                .build()?;

            let menu = MenuBuilder::new(app)
                .item(&app_menu)
                .item(&file_menu)
                .item(&edit_menu)
                .item(&view_menu)
                .build()?;

            app.set_menu(menu)?;
            app.on_menu_event(|app_handle, event| {
                let _ = app_handle.emit("menu-action", event.id().as_ref());
            });
            Ok(())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_dev_worker_dir() {
        let dir = resolve_worker_dir();
        assert!(
            dir.join("main.py").exists(),
            "worker/main.py should exist at {:?}",
            dir
        );
    }

    #[test]
    fn normalizes_nested_sql_table_result() {
        let raw = json!({
            "ok": true,
            "elapsed_ms": 14.2,
            "stdout": "",
            "stderr": "",
            "images": [],
            "output": {
                "kind": "table",
                "var_name": "ventas",
                "total_rows": 5000,
                "columns": [{"name": "region", "dtype": "object", "null_pct": 0.0}],
                "rows": [["Norte"]],
                "memory_bytes": 1024,
                "sampled": true,
                "total_unfiltered": 14820
            },
            "error": null
        });
        let norm = normalize_cell_result(raw);
        assert_eq!(norm["ok"], true);
        assert_eq!(norm["kind"], "table");
        assert_eq!(norm["duration_ms"], 14.2);
        assert_eq!(norm["var_name"], "ventas");
        assert_eq!(norm["is_sampled"], true);
        assert_eq!(norm["full_row_count"], 14820);
        assert_eq!(norm["total_rows"], 5000);
    }

    #[test]
    fn normalizes_nested_error_and_image_results() {
        let err_raw = json!({
            "ok": false,
            "elapsed_ms": 3.1,
            "stdout": "",
            "stderr": "",
            "images": [],
            "output": null,
            "error": {
                "type": "ZeroDivisionError",
                "message": "division by zero",
                "traceback": "Traceback..."
            }
        });
        let err_norm = normalize_cell_result(err_raw);
        assert_eq!(err_norm["ok"], false);
        assert_eq!(err_norm["error_type"], "ZeroDivisionError");
        assert_eq!(err_norm["error_msg"], "division by zero");
        assert_eq!(err_norm["traceback"], "Traceback...");

        let img_raw = json!({
            "ok": true,
            "elapsed_ms": 42.0,
            "stdout": "",
            "stderr": "",
            "images": ["iVBORw0KGgo="],
            "output": null,
            "error": null
        });
        let img_norm = normalize_cell_result(img_raw);
        assert_eq!(img_norm["kind"], "image");
        assert_eq!(img_norm["image_png_base64"], "iVBORw0KGgo=");
    }

    #[test]
    fn normalizes_vars_array_to_object() {
        let raw = json!([
            {"name": "ventas", "type": "DataFrame", "shape": "5,000 × 4", "memory_bytes": 4096},
            {"name": "ticket", "type": "float", "shape": "420.5", "memory_bytes": 24}
        ]);
        let norm = normalize_vars_result(raw);
        let vars = norm["vars"].as_array().unwrap();
        assert_eq!(vars.len(), 2);
        assert_eq!(vars[0]["dtype"], "DataFrame");
        assert_eq!(vars[0]["summary"], "5,000 × 4");
        assert_eq!(vars[0]["is_tabular"], true);
        assert_eq!(vars[1]["is_tabular"], false);
    }
}
