use serde_json::{json, Value};
use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub fn resolve_uv() -> String {
    #[cfg(windows)]
    {
        if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
            for rel in [
                ".local\\bin\\uv.exe",
                ".cargo\\bin\\uv.exe",
                "AppData\\Local\\Programs\\uv\\uv.exe",
            ] {
                let p = PathBuf::from(&home).join(rel);
                if p.exists() {
                    return p.to_string_lossy().to_string();
                }
            }
        }
        "uv.exe".to_string()
    }

    #[cfg(not(windows))]
    {
        if let Ok(home) = std::env::var("HOME") {
            for rel in [".local/bin/uv", ".cargo/bin/uv"] {
                let p = PathBuf::from(&home).join(rel);
                if p.exists() {
                    return p.to_string_lossy().to_string();
                }
            }
        }
        for candidate in ["/opt/homebrew/bin/uv", "/usr/local/bin/uv", "uv"] {
            if candidate == "uv" || Path::new(candidate).exists() {
                return candidate.to_string();
            }
        }
        "uv".to_string()
    }
}

/// Checks if `uv` is runnable on this machine and returns its version string if found.
pub fn check_uv_version() -> Option<String> {
    let uv = resolve_uv();
    let mut cmd = Command::new(&uv);
    cmd.arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let output = cmd.output().ok()?;
    if !output.status.success() {
        return None;
    }
    let ver = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if ver.is_empty() {
        None
    } else {
        Some(ver)
    }
}

/// Installs Astral's `uv` using the official OS-native standalone installer.
pub async fn install_uv_bootstrap() -> Result<String, String> {
    #[cfg(unix)]
    let output = tokio::process::Command::new("sh")
        .args(["-c", "curl -LsSf https://astral.sh/uv/install.sh | sh"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await
        .map_err(|e| format!("Failed to launch uv installer: {}", e))?;

    #[cfg(windows)]
    let output = {
        let mut cmd = tokio::process::Command::new("powershell");
        cmd.args([
            "-ExecutionPolicy",
            "ByPass",
            "-NoProfile",
            "-Command",
            "irm https://astral.sh/uv/install.ps1 | iex",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(0x08000000); // CREATE_NO_WINDOW
        cmd.output()
            .await
            .map_err(|e| format!("Failed to launch uv installer: {}", e))?
    };

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        return Err(format!("uv installer failed: {}", detail));
    }

    check_uv_version().ok_or_else(|| {
        "uv installer finished, but `uv` was not found in PATH or ~/.local/bin. Please restart Runa."
            .to_string()
    })
}

pub fn find_existing_venv_python(dir: &Path) -> Option<PathBuf> {
    #[cfg(windows)]
    let candidates = [
        ".venv/Scripts/python.exe",
        "venv/Scripts/python.exe",
        ".venv/bin/python",
        ".venv/bin/python3",
        "venv/bin/python",
        "venv/bin/python3",
    ];

    #[cfg(not(windows))]
    let candidates = [
        ".venv/bin/python",
        ".venv/bin/python3",
        "venv/bin/python",
        "venv/bin/python3",
    ];

    for rel in candidates {
        let p = dir.join(rel);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

pub fn venv_has_worker_deps(venv_python: &Path) -> bool {
    let mut cmd = Command::new(venv_python);
    cmd.args(["-c", "import duckdb, pandas, matplotlib"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    cmd.status().map(|s| s.success()).unwrap_or(false)
}

#[cfg(test)]
pub fn resolve_worker_dir() -> PathBuf {
    resolve_worker_dir_with_bundle(None, None)
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let target = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir_recursive(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

/// Resolves the writable worker directory across dev builds and packaged macOS/Linux bundles.
/// If running from a read-only app bundle (`resource_dir/worker`), syncs the tiny (~35 KB)
/// worker sources into `app_data_dir/worker` so `uv` can create its `.venv` there cleanly.
pub fn resolve_worker_dir_with_bundle(
    resource_dir: Option<&Path>,
    app_data_dir: Option<&Path>,
) -> PathBuf {
    if let Ok(env_dir) = std::env::var("PYWORKBENCH_WORKER_DIR") {
        let p = PathBuf::from(env_dir);
        if p.join("main.py").exists() {
            return p;
        }
    }

    // Packaged bundle: sync bundled read-only worker sources into writable app_data_dir/worker
    if let Some(res_dir) = resource_dir {
        let bundled = res_dir.join("worker");
        if bundled.join("main.py").exists() {
            if let Some(data_dir) = app_data_dir {
                let writable = data_dir.join("worker");
                let _ = std::fs::create_dir_all(&writable);
                for file in ["main.py", "pyproject.toml", "uv.lock"] {
                    let src = bundled.join(file);
                    if src.is_file() {
                        let _ = std::fs::copy(&src, writable.join(file));
                    }
                }
                let pkg_src = bundled.join("runa_worker");
                if pkg_src.is_dir() {
                    let _ = copy_dir_recursive(&pkg_src, &writable.join("runa_worker"));
                }
                if writable.join("main.py").exists() {
                    return writable;
                }
            }
            return bundled;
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

    PathBuf::from("worker")
}

/// Natural numeric, case-insensitive string ordering (e.g. `file_2.csv` < `file_10.csv`).
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let mut ai = a.chars().peekable();
    let mut bi = b.chars().peekable();

    loop {
        match (ai.peek(), bi.peek()) {
            (None, None) => return a.cmp(b),
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(&ac), Some(&bc)) if ac.is_ascii_digit() && bc.is_ascii_digit() => {
                let mut a_num = String::new();
                while let Some(&c) = ai.peek() {
                    if c.is_ascii_digit() {
                        a_num.push(c);
                        ai.next();
                    } else {
                        break;
                    }
                }
                let mut b_num = String::new();
                while let Some(&c) = bi.peek() {
                    if c.is_ascii_digit() {
                        b_num.push(c);
                        bi.next();
                    } else {
                        break;
                    }
                }
                let a_trimmed = a_num.trim_start_matches('0');
                let b_trimmed = b_num.trim_start_matches('0');
                let ord = a_trimmed
                    .len()
                    .cmp(&b_trimmed.len())
                    .then_with(|| a_trimmed.cmp(b_trimmed))
                    .then_with(|| a_num.len().cmp(&b_num.len()));
                if ord != Ordering::Equal {
                    return ord;
                }
            }
            (Some(&ac), Some(&bc)) => {
                ai.next();
                bi.next();
                let ord = ac.to_lowercase().cmp(bc.to_lowercase());
                if ord != Ordering::Equal {
                    return ord;
                }
            }
        }
    }
}

fn should_skip_workspace_entry(name: &str, is_dir: bool) -> bool {
    if name.starts_with('.') {
        return true;
    }
    if is_dir {
        matches!(
            name,
            "__pycache__"
                | "node_modules"
                | "venv"
                | "env"
                | "target"
                | "dist"
                | "build"
                | "site-packages"
                | "htmlcov"
        )
    } else {
        false
    }
}

fn collect_workspace_files_recursive(
    root: &Path,
    current: &Path,
    depth: usize,
    max_depth: usize,
    max_files: usize,
    items: &mut Vec<(String, Value)>,
) {
    if depth > max_depth || items.len() >= max_files {
        return;
    }
    let Ok(entries) = std::fs::read_dir(current) else {
        return;
    };
    for entry in entries.flatten() {
        if items.len() >= max_files {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if ft.is_symlink() {
            continue;
        }
        let is_dir = ft.is_dir();
        if should_skip_workspace_entry(&name, is_dir) {
            continue;
        }
        if is_dir {
            collect_workspace_files_recursive(
                root,
                &path,
                depth + 1,
                max_depth,
                max_files,
                items,
            );
        } else if ft.is_file() {
            let rel_name = path
                .strip_prefix(root)
                .ok()
                .map(|rel| {
                    rel.components()
                        .map(|c| c.as_os_str().to_string_lossy())
                        .collect::<Vec<_>>()
                        .join("/")
                })
                .unwrap_or(name);
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            let category = match ext.as_str() {
                "csv" | "parquet" | "xlsx" | "json" | "tsv" | "sqlite" | "db" | "duckdb" => {
                    "dataset"
                }
                "py" | "ipynb" => "document",
                "pdf" | "html" | "png" | "svg" => "export",
                _ => "other",
            };
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            items.push((
                rel_name.clone(),
                json!({
                    "name": rel_name,
                    "path": path.to_string_lossy(),
                    "category": category,
                    "size_bytes": size,
                }),
            ));
        }
    }
}

pub fn list_workspace_files(dir: &Path) -> Vec<Value> {
    const MAX_DEPTH: usize = 4;
    const MAX_FILES: usize = 500;
    let mut items: Vec<(String, Value)> = Vec::new();
    collect_workspace_files_recursive(dir, dir, 0, MAX_DEPTH, MAX_FILES, &mut items);
    items.sort_by(|(a, _), (b, _)| natural_cmp(a, b));
    items.into_iter().map(|(_, v)| v).collect()
}

fn validate_single_filename(raw: &str) -> Result<String, String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err("File name cannot be empty".to_string());
    }
    if name == "." || name == ".." {
        return Err("Invalid file name".to_string());
    }
    if name.contains('/') || name.contains('\\') || name.contains('\0') {
        return Err("Use a plain file name without path separators".to_string());
    }
    Ok(name.to_string())
}

pub fn create_workspace_file(workspace_dir: &Path, name: &str) -> Result<PathBuf, String> {
    let clean = validate_single_filename(name)?;
    let canon_ws = std::fs::canonicalize(workspace_dir)
        .map_err(|_| "Open a valid project folder first".to_string())?;
    let target = canon_ws.join(&clean);
    if target.exists() {
        return Err(format!("A file named '{clean}' already exists"));
    }
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&target)
        .map_err(|e| format!("Could not create '{clean}': {e}"))?;
    Ok(target)
}

pub fn rename_workspace_file(
    workspace_dir: &Path,
    old_path: &Path,
    new_name: &str,
) -> Result<PathBuf, String> {
    let clean = validate_single_filename(new_name)?;
    let canon_ws = std::fs::canonicalize(workspace_dir)
        .map_err(|_| "Invalid project folder".to_string())?;
    let canon_old = std::fs::canonicalize(old_path)
        .map_err(|_| "Original file does not exist".to_string())?;
    if !canon_old.starts_with(&canon_ws) || !canon_old.is_file() {
        return Err("Only files inside the active workspace can be renamed".to_string());
    }
    let parent = canon_old
        .parent()
        .ok_or_else(|| "Invalid parent path".to_string())?;
    let target = parent.join(&clean);
    if target == canon_old {
        return Ok(canon_old);
    }
    let is_case_only = canon_old
        .file_name()
        .map(|f| f.to_string_lossy().eq_ignore_ascii_case(&clean))
        .unwrap_or(false);
    if !is_case_only && target.exists() {
        return Err(format!("A file named '{clean}' already exists"));
    }
    std::fs::rename(&canon_old, &target)
        .map_err(|e| format!("Could not rename to '{clean}': {e}"))?;
    Ok(target)
}

pub fn delete_workspace_file(workspace_dir: &Path, target_path: &Path) -> Result<(), String> {
    let canon_ws = std::fs::canonicalize(workspace_dir)
        .map_err(|_| "Invalid project folder".to_string())?;
    let canon_target = std::fs::canonicalize(target_path)
        .map_err(|_| "File does not exist".to_string())?;
    if !canon_target.starts_with(&canon_ws) || canon_target == canon_ws || !canon_target.is_file() {
        return Err("Only files inside the active workspace can be deleted".to_string());
    }
    std::fs::remove_file(&canon_target)
        .map_err(|e| format!("Could not delete file: {e}"))?;
    Ok(())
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
    fn natural_cmp_orders_numbers_numerically() {
        let mut names = vec!["parte_10.csv", "parte_2.csv", "parte_1.csv", "parte_20.csv"];
        names.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            names,
            vec!["parte_1.csv", "parte_2.csv", "parte_10.csv", "parte_20.csv"]
        );
    }

    #[test]
    fn natural_cmp_handles_huge_numbers_exceeding_u64() {
        // >25 digits (far beyond u64::MAX = 18446744073709551615)
        let a = "batch_99999999999999999999999999.parquet";
        let b = "batch_100000000000000000000000000.parquet";
        let c = "batch_100000000000000000000000001.parquet";
        assert_eq!(natural_cmp(a, b), Ordering::Less);
        assert_eq!(natural_cmp(b, c), Ordering::Less);
        assert_eq!(natural_cmp(c, a), Ordering::Greater);
    }

    #[test]
    fn natural_cmp_handles_leading_zeros() {
        let mut items = vec!["10", "01", "2", "1", "00", "0"];
        items.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(items, vec!["0", "00", "1", "01", "2", "10"]);
    }

    #[test]
    fn natural_cmp_handles_empty_unicode_and_equal_paths() {
        assert_eq!(natural_cmp("", ""), Ordering::Equal);
        assert_eq!(natural_cmp("", "a"), Ordering::Less);
        assert_eq!(natural_cmp("a", ""), Ordering::Greater);

        assert_eq!(
            natural_cmp("data/ventas_2026.csv", "data/ventas_2026.csv"),
            Ordering::Equal
        );

        let mut unicode = vec!["Ñandú.csv", "ñame.csv", "árbol.csv", "Árbol.csv"];
        unicode.sort_by(|a, b| natural_cmp(a, b));
        // Case-insensitive Unicode ordering with deterministic tie-breaker
        assert_eq!(unicode, vec!["Árbol.csv", "árbol.csv", "ñame.csv", "Ñandú.csv"]);
    }

    #[test]
    fn list_workspace_files_handles_nonexistent_and_empty_dir() {
        let missing = std::env::temp_dir().join("pyworkbench_nonexistent_dir_qa_99999");
        let _ = std::fs::remove_dir_all(&missing);
        assert!(list_workspace_files(&missing).is_empty());

        let empty_dir = std::env::temp_dir().join(format!(
            "pyworkbench_empty_dir_qa_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&empty_dir);
        std::fs::create_dir_all(&empty_dir).expect("create temp empty dir");
        assert!(list_workspace_files(&empty_dir).is_empty());
        let _ = std::fs::remove_dir_all(&empty_dir);
    }

    #[test]
    fn workspace_file_create_rename_delete_and_guards() {
        let ws = std::env::temp_dir().join(format!(
            "pyworkbench_file_crud_test_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&ws);
        std::fs::create_dir_all(&ws).unwrap();

        // Reject traversal & invalid names
        assert!(create_workspace_file(&ws, "../evil.py").is_err());
        assert!(create_workspace_file(&ws, "sub/file.py").is_err());
        assert!(create_workspace_file(&ws, "   ").is_err());

        // Create
        let created = create_workspace_file(&ws, "config.py").unwrap();
        assert!(created.is_file());
        assert!(create_workspace_file(&ws, "config.py").is_err());

        // Rename
        let renamed = rename_workspace_file(&ws, &created, "settings.py").unwrap();
        assert!(renamed.is_file());
        assert!(!created.exists());
        assert!(rename_workspace_file(&ws, &renamed, "../escape.py").is_err());

        // Guard against deleting files outside workspace
        let outside = std::env::temp_dir().join(format!(
            "pyworkbench_outside_test_{}.txt",
            std::process::id()
        ));
        std::fs::write(&outside, "keep").unwrap();
        assert!(delete_workspace_file(&ws, &outside).is_err());
        assert!(outside.is_file());

        // Delete inside workspace
        delete_workspace_file(&ws, &renamed).unwrap();
        assert!(!renamed.exists());

        let _ = std::fs::remove_file(&outside);
        let _ = std::fs::remove_dir_all(&ws);
    }

    #[test]
    fn list_workspace_files_discovers_nested_datasets_and_skips_noise_dirs() {
        let ws = std::env::temp_dir().join(format!(
            "pyworkbench_nested_files_test_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&ws);
        std::fs::create_dir_all(ws.join("datasets/raw")).unwrap();
        std::fs::create_dir_all(ws.join("src")).unwrap();
        std::fs::create_dir_all(ws.join("venv/lib")).unwrap();
        std::fs::create_dir_all(ws.join("node_modules/pkg")).unwrap();

        std::fs::write(ws.join("datasets/creditcard.csv"), "a,b\n1,2").unwrap();
        std::fs::write(ws.join("datasets/raw/part_2.parquet"), "p2").unwrap();
        std::fs::write(ws.join("datasets/raw/part_10.parquet"), "p10").unwrap();
        std::fs::write(ws.join("src/config.py"), "X = 1\n").unwrap();
        std::fs::write(ws.join("venv/lib/ignored.py"), "nope").unwrap();
        std::fs::write(ws.join("node_modules/pkg/ignored.json"), "{}").unwrap();

        let files = list_workspace_files(&ws);
        let names: Vec<&str> = files.iter().filter_map(|v| v["name"].as_str()).collect();
        assert_eq!(
            names,
            vec![
                "datasets/creditcard.csv",
                "datasets/raw/part_2.parquet",
                "datasets/raw/part_10.parquet",
                "src/config.py",
            ]
        );
        assert_eq!(files[0]["category"], "dataset");
        assert_eq!(files[3]["category"], "document");

        let _ = std::fs::remove_dir_all(&ws);
    }

    #[test]
    fn check_uv_version_does_not_panic() {
        // On developer/CI machines with uv installed this returns Some("uv ...");
        // on bare machines it cleanly returns None without panicking.
        let ver = check_uv_version();
        if let Some(v) = ver {
            assert!(v.to_lowercase().contains("uv"));
        }
    }
}
