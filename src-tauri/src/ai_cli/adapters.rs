use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::ffi::OsString;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;
use std::time::Duration;
use tokio::process::Command;

#[cfg(windows)]
const PATH_SEP: char = ';';
#[cfg(not(windows))]
const PATH_SEP: char = ':';

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static RESOLVED_PATH: OnceLock<String> = OnceLock::new();

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AiCliInfo {
    pub id: String,
    pub label: String,
    pub path: Option<String>,
    pub available: bool,
}

pub(crate) fn get_resolved_path() -> String {
    RESOLVED_PATH
        .get_or_init(|| {
            let mut entries: Vec<String> = Vec::new();
            let mut seen: HashSet<String> = HashSet::new();

            let mut push_dir = |d: String| {
                let trimmed = d.trim();
                if !trimmed.is_empty() && seen.insert(trimmed.to_string()) {
                    entries.push(trimmed.to_string());
                }
            };

            #[cfg(windows)]
            {
                if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
                    for rel in [
                        ".local\\bin",
                        ".opencode\\bin",
                        ".gemini\\bin",
                        ".cargo\\bin",
                        "AppData\\Roaming\\npm",
                        "AppData\\Local\\Programs\\Ollama",
                        ".volta\\bin",
                        ".bun\\bin",
                        "bin",
                    ] {
                        push_dir(PathBuf::from(&home).join(rel).to_string_lossy().to_string());
                    }
                }
                if let Ok(cur) = std::env::var("PATH") {
                    for part in cur.split(PATH_SEP) {
                        push_dir(part.to_string());
                    }
                }
                entries.join(";")
            }

            #[cfg(not(windows))]
            {
                if let Ok(home) = std::env::var("HOME") {
                    for rel in [
                        ".local/bin",
                        ".opencode/bin",
                        ".gemini/bin",
                        ".cargo/bin",
                        ".npm-global/bin",
                        ".volta/bin",
                        ".bun/bin",
                        "bin",
                    ] {
                        push_dir(PathBuf::from(&home).join(rel).to_string_lossy().to_string());
                    }
                }
                for sys in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"] {
                    push_dir(sys.to_string());
                }
                if let Ok(cur) = std::env::var("PATH") {
                    for part in cur.split(PATH_SEP) {
                        push_dir(part.to_string());
                    }
                }

                // Probe login shell PATH once so macOS .app bundles discover nvm/homebrew/local CLIs
                let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
                if let Ok(output) = std::process::Command::new(&shell)
                    .args(["-lc", "printf %s \"$PATH\""])
                    .stdin(Stdio::null())
                    .stderr(Stdio::null())
                    .output()
                {
                    if output.status.success() {
                        let shell_path = String::from_utf8_lossy(&output.stdout);
                        for part in shell_path.split(PATH_SEP) {
                            push_dir(part.to_string());
                        }
                    }
                }

                entries.join(":")
            }
        })
        .clone()
}

pub(crate) fn find_binary_in_path(name: &str, path_env: &str) -> Option<String> {
    for dir in path_env.split(PATH_SEP) {
        if dir.is_empty() {
            continue;
        }
        #[cfg(windows)]
        {
            let lower = name.to_ascii_lowercase();
            let has_ext = lower.ends_with(".exe")
                || lower.ends_with(".cmd")
                || lower.ends_with(".bat")
                || lower.ends_with(".ps1");
            let candidates: Vec<String> = if has_ext {
                vec![name.to_string()]
            } else {
                vec![
                    format!("{name}.exe"),
                    format!("{name}.cmd"),
                    format!("{name}.bat"),
                    name.to_string(),
                ]
            };
            for cand_name in candidates {
                let candidate = Path::new(dir).join(cand_name);
                if candidate.is_file() {
                    return Some(candidate.to_string_lossy().to_string());
                }
            }
        }
        #[cfg(not(windows))]
        {
            let candidate = Path::new(dir).join(name);
            if candidate.is_file() {
                if let Ok(meta) = std::fs::metadata(&candidate) {
                    if meta.permissions().mode() & 0o111 != 0 {
                        return Some(candidate.to_string_lossy().to_string());
                    }
                }
            }
        }
    }
    None
}

pub fn detect_ai_clis() -> Vec<AiCliInfo> {
    let path_env = get_resolved_path();
    let specs = [
        ("claude", "Claude Code CLI"),
        ("codex", "Codex CLI"),
        ("opencode", "OpenCode CLI"),
        ("agy", "Antigravity CLI"),
        ("gemini", "Gemini CLI"),
        ("ollama", "Ollama (local)"),
    ];
    specs
        .iter()
        .map(|(id, label)| {
            let found = find_binary_in_path(id, &path_env);
            AiCliInfo {
                id: (*id).to_string(),
                label: (*label).to_string(),
                available: found.is_some(),
                path: found,
            }
        })
        .collect()
}

pub fn resolve_provider<'a>(
    requested: &str,
    detected: &'a [AiCliInfo],
) -> Result<&'a AiCliInfo, String> {
    if requested == "auto" || requested.is_empty() {
        detected
            .iter()
            .find(|c| c.available)
            .ok_or_else(|| {
                "No se detectó ningún CLI de IA (claude, codex, gemini, opencode u ollama) en PATH"
                    .to_string()
            })
    } else {
        detected
            .iter()
            .find(|c| c.id == requested && c.available)
            .ok_or_else(|| format!("El CLI '{requested}' no está instalado o no aparece en PATH"))
    }
}

/// Minimal shell-like tokenizer for custom CLI commands (handles single/double quotes and escapes).
pub fn split_command_args(raw: &str) -> Result<Vec<String>, String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_single = false;
    let mut in_double = false;
    let mut escaped = false;
    let mut has_token = false;

    for ch in raw.chars() {
        if escaped {
            current.push(ch);
            escaped = false;
            has_token = true;
            continue;
        }
        if ch == '\\' && !in_single {
            escaped = true;
            has_token = true;
            continue;
        }
        if ch == '\'' && !in_double {
            in_single = !in_single;
            has_token = true;
            continue;
        }
        if ch == '"' && !in_single {
            in_double = !in_double;
            has_token = true;
            continue;
        }
        if ch.is_whitespace() && !in_single && !in_double {
            if has_token {
                args.push(std::mem::take(&mut current));
                has_token = false;
            }
            continue;
        }
        current.push(ch);
        has_token = true;
    }

    if in_single || in_double {
        return Err("Comillas sin cerrar en el comando CLI personalizado".to_string());
    }
    if has_token {
        args.push(current);
    }
    if args.is_empty() {
        return Err("Escribe un comando CLI personalizado en Configuración".to_string());
    }
    Ok(args)
}

pub(crate) fn resolve_binary_token(token: &str, path_env: &str) -> Result<String, String> {
    if token.contains('/') || token.contains('\\') {
        let p = Path::new(token);
        if p.is_file() {
            return Ok(token.to_string());
        }
        return Err(format!("No se encontró el binario '{token}'"));
    }
    find_binary_in_path(token, path_env)
        .ok_or_else(|| format!("Comando '{token}' no encontrado en PATH"))
}

pub(crate) fn build_provider_args(
    provider_id: &str,
    model: Option<&str>,
    codex_out_path: &Path,
    custom_args: &[String],
) -> Result<Vec<OsString>, String> {
    let model_clean = model.map(str::trim).filter(|s| !s.is_empty());
    let mut args: Vec<OsString> = Vec::new();

    match provider_id {
        "claude" => {
            args.extend(
                [
                    "-p",
                    "--tools",
                    "",
                    "--no-session-persistence",
                    "--output-format",
                    "stream-json",
                    "--verbose",
                    "--include-partial-messages",
                ]
                .into_iter()
                .map(OsString::from),
            );
            if let Some(m) = model_clean {
                args.push(OsString::from("--model"));
                args.push(OsString::from(m));
            }
        }
        "codex" => {
            args.extend(
                [
                    "exec",
                    "--sandbox",
                    "read-only",
                    "--skip-git-repo-check",
                    "--ephemeral",
                    "--color",
                    "never",
                    "-o",
                ]
                .into_iter()
                .map(OsString::from),
            );
            args.push(codex_out_path.as_os_str().to_os_string());
            if let Some(m) = model_clean {
                args.push(OsString::from("-m"));
                args.push(OsString::from(m));
            }
            args.push(OsString::from("-"));
        }
        "gemini" => {
            if let Some(m) = model_clean {
                args.push(OsString::from("-m"));
                args.push(OsString::from(m));
            }
            args.push(OsString::from("-p"));
            args.push(OsString::from(""));
        }
        "opencode" => {
            args.extend(["run", "--agent", "plan"].into_iter().map(OsString::from));
            if let Some(m) = model_clean {
                args.push(OsString::from("--model"));
                args.push(OsString::from(m));
            }
        }
        "agy" => {
            args.extend(
                [
                    "-p",
                    "--mode",
                    "plan",
                    "--disable-slash-commands",
                    "--output-format",
                    "text",
                ]
                .into_iter()
                .map(OsString::from),
            );
            if let Some(m) = model_clean {
                args.push(OsString::from("--model"));
                args.push(OsString::from(m));
            }
        }
        "ollama" => {
            let model = model_clean.unwrap_or("qwen2.5-coder:3b");
            args.push(OsString::from("run"));
            args.push(OsString::from(model));
        }
        "custom" => {
            args.extend(custom_args.iter().map(OsString::from));
        }
        other => {
            return Err(format!("Proveedor IA no soportado: {other}"));
        }
    }

    Ok(args)
}

/// Verify that the selected CLI provider (or custom command) exists and responds cleanly.
pub async fn test_ai_cli(
    provider: &str,
    custom_command: Option<&str>,
) -> Result<String, String> {
    if provider == "off" {
        return Err("Sugerencia bajo demanda está desactivada".to_string());
    }
    let path_env = get_resolved_path();
    let (label, bin_path) = if provider == "custom" {
        let raw = custom_command.unwrap_or("").trim();
        let tokens = split_command_args(raw)?;
        let bin = resolve_binary_token(&tokens[0], &path_env)?;
        (tokens[0].clone(), bin)
    } else {
        let detected = detect_ai_clis();
        let chosen = resolve_provider(provider, &detected)?;
        let bin = chosen
            .path
            .clone()
            .ok_or_else(|| format!("CLI '{}' no encontrado en PATH", chosen.id))?;
        (chosen.id.clone(), bin)
    };

    let mut test_cmd = Command::new(&bin_path);
    test_cmd
        .arg("--version")
        .env("PATH", &path_env)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        test_cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = tokio::time::timeout(Duration::from_secs(6), test_cmd.output())
        .await
        .map_err(|_| format!("Tiempo agotado verificando '{label}'"))?
        .map_err(|e| format!("No se pudo ejecutar '{label}': {e}"))?;

    let ver_line = String::from_utf8_lossy(&output.stdout)
        .lines()
        .chain(String::from_utf8_lossy(&output.stderr).lines())
        .find(|l| !l.trim().is_empty())
        .unwrap_or("")
        .trim()
        .chars()
        .take(64)
        .collect::<String>();

    if ver_line.is_empty() {
        Ok(format!("✓ {label} listo ({bin_path})"))
    } else {
        Ok(format!("✓ {label} listo · {ver_line}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_provider_handles_auto_and_explicit() {
        let list = vec![
            AiCliInfo {
                id: "claude".into(),
                label: "Claude".into(),
                path: None,
                available: false,
            },
            AiCliInfo {
                id: "codex".into(),
                label: "Codex".into(),
                path: Some("/usr/local/bin/codex".into()),
                available: true,
            },
        ];

        let auto = resolve_provider("auto", &list).unwrap();
        assert_eq!(auto.id, "codex");

        assert!(resolve_provider("claude", &list).is_err());
        assert_eq!(resolve_provider("codex", &list).unwrap().id, "codex");
    }

    #[test]
    fn split_command_args_handles_quotes_and_errors() {
        assert_eq!(
            split_command_args("llm -m 'gpt-4o-mini' --system \"code only\"").unwrap(),
            vec!["llm", "-m", "gpt-4o-mini", "--system", "code only"]
        );
        assert!(split_command_args("   ").is_err());
        assert!(split_command_args("llm \"unclosed").is_err());
    }

    #[test]
    fn build_provider_args_configures_all_supported_providers() {
        let codex_out = Path::new("/tmp/codex_out.txt");
        let to_strings = |args: Vec<OsString>| -> Vec<String> {
            args.into_iter()
                .map(|s| s.to_string_lossy().into_owned())
                .collect()
        };

        let claude = to_strings(
            build_provider_args("claude", Some("sonnet"), codex_out, &[]).unwrap(),
        );
        assert!(claude.contains(&"--output-format".to_string()));
        assert!(claude.contains(&"stream-json".to_string()));
        assert_eq!(&claude[claude.len() - 2..], ["--model", "sonnet"]);

        let codex = to_strings(
            build_provider_args("codex", Some("o4-mini"), codex_out, &[]).unwrap(),
        );
        assert_eq!(codex[0], "exec");
        assert!(codex.contains(&"/tmp/codex_out.txt".to_string()));
        assert_eq!(&codex[codex.len() - 3..], ["-m", "o4-mini", "-"]);

        let opencode = to_strings(
            build_provider_args("opencode", Some("gpt-5"), codex_out, &[]).unwrap(),
        );
        assert_eq!(opencode, vec!["run", "--agent", "plan", "--model", "gpt-5"]);

        let agy = to_strings(build_provider_args("agy", None, codex_out, &[]).unwrap());
        assert_eq!(
            agy,
            vec![
                "-p",
                "--mode",
                "plan",
                "--disable-slash-commands",
                "--output-format",
                "text"
            ]
        );

        let gemini = to_strings(
            build_provider_args("gemini", Some("gemini-2.5-pro"), codex_out, &[]).unwrap(),
        );
        assert_eq!(gemini, vec!["-m", "gemini-2.5-pro", "-p", ""]);

        let ollama_default =
            to_strings(build_provider_args("ollama", Some("  "), codex_out, &[]).unwrap());
        assert_eq!(ollama_default, vec!["run", "qwen2.5-coder:3b"]);

        let custom = to_strings(
            build_provider_args(
                "custom",
                None,
                codex_out,
                &["--flag".to_string(), "val".to_string()],
            )
            .unwrap(),
        );
        assert_eq!(custom, vec!["--flag", "val"]);

        assert!(build_provider_args("unknown-cli", None, codex_out, &[]).is_err());
    }
}
