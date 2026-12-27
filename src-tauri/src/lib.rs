mod ai_cli;
mod commands;
mod env;
mod format;
mod menu;
mod normalize;
mod pty;
mod worker;

use ai_cli::AiCliManager;
use env::resolve_worker_dir_with_bundle;
use menu::setup_app_menu;
use pty::PtyManager;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::Manager;
use worker::WorkerSupervisor;

pub struct AppState {
    pub worker: Arc<WorkerSupervisor>,
    pub workspace_dir: Mutex<PathBuf>,
    pub pty: PtyManager,
    pub ai: AiCliManager,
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
                .or_else(|_| std::env::var("USERPROFILE"))
                .map(PathBuf::from)
                .unwrap_or_else(|_| PathBuf::from("."));

            app.manage(AppState {
                worker: Arc::new(WorkerSupervisor::new(worker_dir)),
                workspace_dir: Mutex::new(workspace_dir),
                pty: PtyManager::new(),
                ai: AiCliManager::new(),
            });

            setup_app_menu(app).map_err(Into::into)
        })
        .invoke_handler(tauri::generate_handler![
            commands::worker::start_worker,
            commands::worker::get_worker_status,
            commands::worker::get_worker_rss,
            commands::worker::run_sql,
            commands::worker::run_python,
            commands::worker::debug_set_breakpoints,
            commands::worker::debug_command,
            commands::worker::debug_state,
            commands::worker::fetch_rows,
            commands::worker::list_vars,
            commands::worker::complete_python,
            commands::worker::lint_python,
            commands::worker::hover_python,
            commands::worker::format_python,
            commands::worker::cancel_execution,
            commands::worker::force_kill_worker,
            commands::worker::reset_worker_memory,
            commands::worker::switch_python_version,
            commands::worker::restart_worker,
            commands::worker::install_package,
            commands::files::load_document,
            commands::files::save_document,
            commands::files::get_file_mtime,
            commands::files::read_text_file,
            commands::files::parse_document_text,
            commands::files::serialize_document_text,
            commands::files::list_system_monospace_fonts,
            commands::files::save_text_file,
            commands::files::get_workspace_dir,
            commands::files::set_workspace_dir,
            commands::worker::init_project_env,
            commands::worker::bootstrap_existing_venv,
            commands::worker::use_base_env,
            commands::worker::check_project_env,
            commands::worker::check_uv_status,
            commands::worker::install_uv,
            commands::worker::attach_db,
            commands::worker::detach_db,
            commands::worker::list_connections,
            commands::files::list_workspace_files,
            commands::files::create_workspace_file,
            commands::files::rename_workspace_file,
            commands::files::delete_workspace_file,
            commands::pty::pty_spawn,
            commands::pty::pty_write,
            commands::pty::pty_resize,
            commands::pty::pty_kill,
            commands::ai::set_app_language,
            commands::ai::ai_detect_clis,
            commands::ai::ai_test_cli,
            commands::ai::ai_suggest,
            commands::ai::ai_cancel,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
