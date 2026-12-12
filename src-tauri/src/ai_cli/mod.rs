mod adapters;
mod prompt;

use adapters::{build_provider_args, get_resolved_path, resolve_binary_token};
use prompt::{parse_claude_stream_line, ClaudeStreamEvent};
use serde::Deserialize;
use serde_json::json;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub use adapters::{detect_ai_clis, resolve_provider, split_command_args, test_ai_cli, AiCliInfo};
pub use prompt::{build_suggestion_prompt, clean_ai_suggestion};

const AI_TIMEOUT_SECS: u64 = 45;

#[derive(Debug, Clone, Deserialize)]
pub struct AiSuggestRequest {
    pub request_id: String,
    pub provider: String, // "auto" | "claude" | "codex" | "gemini" | "opencode" | "ollama" | "custom" | "off"
    pub model: Option<String>,
    pub custom_command: Option<String>,
    pub cell_type: String, // "py" | "sql"
    pub prefix: String,
    pub suffix: String,
    pub instruction: Option<String>,
    pub prior_cells: Option<String>,
    pub ram_context: Option<String>,
}

struct ActiveRun {
    request_id: String,
    pgid: i32,
}

pub struct AiCliManager {
    active: Arc<Mutex<Option<ActiveRun>>>,
}

impl AiCliManager {
    pub fn new() -> Self {
        Self {
            active: Arc::new(Mutex::new(None)),
        }
    }

    pub fn cancel_all(&self) {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(run) = guard.take() {
                kill_process_group(run.pgid);
            }
        }
    }

    pub fn cancel_request(&self, request_id: &str) {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(ref run) = *guard {
                if request_id.is_empty() || run.request_id == request_id {
                    let pgid = run.pgid;
                    *guard = None;
                    kill_process_group(pgid);
                }
            }
        }
    }

    pub async fn suggest(&self, app: AppHandle, req: AiSuggestRequest) -> Result<(), String> {
        if req.provider == "off" {
            return Err("Sugerencias IA desactivadas en Configuración".to_string());
        }

        let full_path_env = get_resolved_path();
        let (chosen_id, bin_path, custom_args) = if req.provider == "custom" {
            let raw_cmd = req.custom_command.as_deref().unwrap_or("").trim();
            let tokens = split_command_args(raw_cmd)?;
            let bin = resolve_binary_token(&tokens[0], &full_path_env)?;
            ("custom".to_string(), bin, tokens[1..].to_vec())
        } else {
            let detected = detect_ai_clis();
            let chosen = resolve_provider(&req.provider, &detected)?;
            let bin = chosen
                .path
                .clone()
                .ok_or_else(|| format!("CLI '{}' no encontrado en PATH", chosen.id))?;
            (chosen.id.clone(), bin, Vec::new())
        };

        // Cancel any previous in-flight suggestion immediately
        self.cancel_all();

        let prompt = build_suggestion_prompt(&req);
        let temp_dir = create_ephemeral_sandbox_dir()?;
        let codex_out_path = temp_dir.join("codex_out.txt");

        let provider_args = match build_provider_args(
            &chosen_id,
            req.model.as_deref(),
            &codex_out_path,
            &custom_args,
        ) {
            Ok(args) => args,
            Err(err) => {
                let _ = std::fs::remove_dir_all(&temp_dir);
                return Err(err);
            }
        };

        let mut cmd = Command::new(&bin_path);
        cmd.current_dir(&temp_dir)
            .env("PATH", &full_path_env)
            .env("NO_COLOR", "1")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .args(&provider_args);

        // Put child in its own process group so Esc/cancel kills entire subtree cleanly
        #[cfg(unix)]
        unsafe {
            cmd.pre_exec(|| {
                libc::setpgid(0, 0);
                Ok(())
            });
        }
        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd.spawn().map_err(|e| {
            let _ = std::fs::remove_dir_all(&temp_dir);
            format!("No se pudo lanzar {chosen_id}: {e}")
        })?;

        let pgid = child.id().map(|p| p as i32).unwrap_or(0);
        if pgid > 0 {
            if let Ok(mut guard) = self.active.lock() {
                *guard = Some(ActiveRun {
                    request_id: req.request_id.clone(),
                    pgid,
                });
            }
        }

        let active_arc = Arc::clone(&self.active);
        let request_id = req.request_id.clone();
        let provider_id = chosen_id;
        let prefix = req.prefix.clone();

        tokio::spawn(async move {
            // Write prompt to stdin and close it promptly (timeout guards CLIs that ignore stdin)
            if let Some(mut stdin) = child.stdin.take() {
                let prompt_bytes = prompt.into_bytes();
                let _ = tokio::time::timeout(Duration::from_secs(5), async {
                    let _ = stdin.write_all(&prompt_bytes).await;
                    let _ = stdin.shutdown().await;
                })
                .await;
            }

            let stdout = child.stdout.take();
            let stderr = child.stderr.take();

            let stderr_handle = tokio::spawn(async move {
                let mut buf = String::new();
                if let Some(mut err) = stderr {
                    let _ = err.read_to_string(&mut buf).await;
                }
                buf
            });

            let app_stream = app.clone();
            let req_id_stream = request_id.clone();
            let provider_stream = provider_id.clone();
            let prefix_stream = prefix.clone();

            let stdout_handle = tokio::spawn(async move {
                let mut accumulated = String::new();
                let mut claude_final: Option<String> = None;

                if let Some(out) = stdout {
                    let mut reader = BufReader::new(out);
                    let mut line = String::new();
                    while let Ok(n) = reader.read_line(&mut line).await {
                        if n == 0 {
                            break;
                        }
                        if provider_stream == "claude" {
                            if let Some(ev) = parse_claude_stream_line(&line) {
                                match ev {
                                    ClaudeStreamEvent::Delta(delta) => {
                                        accumulated.push_str(&delta);
                                        let preview =
                                            clean_ai_suggestion(&accumulated, &prefix_stream);
                                        if !preview.is_empty() {
                                            let _ = app_stream.emit(
                                                "ai-chunk",
                                                json!({
                                                    "request_id": req_id_stream,
                                                    "text": preview,
                                                }),
                                            );
                                        }
                                    }
                                    ClaudeStreamEvent::Result(res_text) => {
                                        claude_final = Some(res_text);
                                    }
                                }
                            }
                        } else if provider_stream != "codex" {
                            accumulated.push_str(&line);
                            let preview = clean_ai_suggestion(&accumulated, &prefix_stream);
                            if !preview.is_empty() {
                                let _ = app_stream.emit(
                                    "ai-chunk",
                                    json!({
                                        "request_id": req_id_stream,
                                        "text": preview,
                                    }),
                                );
                            }
                        } else {
                            accumulated.push_str(&line);
                        }
                        line.clear();
                    }
                }
                (accumulated, claude_final)
            });

            let wait_res = tokio::time::timeout(
                Duration::from_secs(AI_TIMEOUT_SECS),
                child.wait(),
            )
            .await;

            // Check if this request was already cancelled before emitting done
            let was_cancelled = {
                let mut guard = active_arc.lock().unwrap_or_else(|e| e.into_inner());
                match *guard {
                    Some(ref run) if run.request_id == request_id => {
                        *guard = None;
                        false
                    }
                    _ => true,
                }
            };

            let (ok, final_text, err_msg) = match wait_res {
                Err(_) => {
                    if pgid > 0 {
                        kill_process_group(pgid);
                    }
                    let _ = child.kill().await;
                    (
                        false,
                        String::new(),
                        Some(format!(
                            "Tiempo agotado ({AI_TIMEOUT_SECS}s) esperando a {provider_id}"
                        )),
                    )
                }
                Ok(Err(e)) => (
                    false,
                    String::new(),
                    Some(format!("Error ejecutando {provider_id}: {e}")),
                ),
                Ok(Ok(status)) => {
                    // Bound pipe joins so background grandchildren holding FDs can never deadlock ai-done
                    let (raw_out, claude_final) = match tokio::time::timeout(
                        Duration::from_secs(2),
                        stdout_handle,
                    )
                    .await
                    {
                        Ok(Ok(res)) => res,
                        _ => (String::new(), None),
                    };
                    let raw_err = match tokio::time::timeout(
                        Duration::from_secs(2),
                        stderr_handle,
                    )
                    .await
                    {
                        Ok(Ok(s)) => s,
                        _ => String::new(),
                    };

                    let raw_text = if provider_id == "codex" {
                        std::fs::read_to_string(&codex_out_path)
                            .ok()
                            .filter(|s| !s.trim().is_empty())
                            .unwrap_or(raw_out)
                    } else if provider_id == "claude" {
                        if !raw_out.trim().is_empty() {
                            raw_out
                        } else {
                            claude_final.unwrap_or_default()
                        }
                    } else {
                        raw_out
                    };

                    let cleaned = clean_ai_suggestion(&raw_text, &prefix);
                    if status.success() && !cleaned.is_empty() {
                        (true, cleaned, None)
                    } else if status.success() {
                        (
                            false,
                            String::new(),
                            Some("Sin sugerencia para esta posición".to_string()),
                        )
                    } else {
                        let snippet = raw_err
                            .lines()
                            .rev()
                            .find(|l| !l.trim().is_empty())
                            .unwrap_or("El CLI devolvió un error (verifica login en Terminal)")
                            .trim()
                            .chars()
                            .take(180)
                            .collect::<String>();
                        (false, String::new(), Some(snippet))
                    }
                }
            };

            let _ = std::fs::remove_dir_all(&temp_dir);

            if !was_cancelled {
                let _ = app.emit(
                    "ai-done",
                    json!({
                        "request_id": request_id,
                        "ok": ok,
                        "text": final_text,
                        "error": err_msg,
                        "provider": provider_id,
                    }),
                );
            }
        });

        Ok(())
    }
}

impl Drop for AiCliManager {
    fn drop(&mut self) {
        self.cancel_all();
    }
}

fn kill_process_group(pgid: i32) {
    if pgid > 0 {
        #[cfg(unix)]
        unsafe {
            libc::kill(-pgid, libc::SIGKILL);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let mut cmd = std::process::Command::new("taskkill");
            cmd.args(["/PID", &pgid.to_string(), "/T", "/F"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW);
            let _ = cmd.status();
        }
    }
}

fn create_ephemeral_sandbox_dir() -> Result<PathBuf, String> {
    let dir = std::env::temp_dir().join(format!("runa-ai-{}", uuid::Uuid::new_v4().simple()));
    std::fs::create_dir_all(&dir).map_err(|e| format!("No se pudo crear sandbox temporal: {e}"))?;
    #[cfg(unix)]
    {
        let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
    }
    Ok(dir)
}
