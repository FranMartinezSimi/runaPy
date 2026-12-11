use crate::ai_cli::{detect_ai_clis, test_ai_cli, AiCliInfo, AiSuggestRequest};
use crate::menu::build_app_menu;
use crate::AppState;
use serde_json::{json, Value};
use tauri::{AppHandle, State};

#[tauri::command]
pub fn set_app_language(app: AppHandle, lang: String) -> Result<(), String> {
    let menu = build_app_menu(&app, &lang).map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn ai_detect_clis() -> Vec<AiCliInfo> {
    detect_ai_clis()
}

#[tauri::command]
pub async fn ai_test_cli(
    provider: String,
    custom_command: Option<String>,
) -> Result<String, String> {
    test_ai_cli(&provider, custom_command.as_deref()).await
}

#[tauri::command]
pub async fn ai_suggest(
    app: AppHandle,
    state: State<'_, AppState>,
    mut req: AiSuggestRequest,
) -> Result<(), String> {
    // Pull lightweight schema-only RAM context from the active Python worker
    if req.ram_context.as_deref().unwrap_or("").is_empty() {
        if let Ok(ctx) = state.worker.rpc("ai_context", json!({})).await {
            if let Some(summary) = ctx.get("summary").and_then(Value::as_str) {
                if !summary.is_empty() {
                    req.ram_context = Some(summary.to_string());
                }
            }
        }
    }
    state.ai.suggest(app, req).await
}

#[tauri::command]
pub fn ai_cancel(state: State<'_, AppState>, request_id: Option<String>) {
    state.ai.cancel_request(request_id.as_deref().unwrap_or(""));
}
