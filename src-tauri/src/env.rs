use serde_json::{json, Value};
use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub fn resolve_uv() -> String {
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

pub fn find_existing_venv_python(dir: &Path) -> Option<PathBuf> {
    for rel in [
        ".venv/bin/python",
        ".venv/bin/python3",
        "venv/bin/python",
        "venv/bin/python3",
    ] {
        let p = dir.join(rel);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

pub fn venv_has_worker_deps(venv_python: &Path) -> bool {
    Command::new(venv_python)
        .args(["-c", "import duckdb, pandas, matplotlib"])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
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

pub fn list_workspace_files(dir: &Path) -> Vec<Value> {
    let mut items: Vec<(String, Value)> = Vec::new();
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name == "__pycache__" || name == "node_modules" {
                continue;
            }
            if path.is_file() {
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
                    name.clone(),
                    json!({
                        "name": name,
                        "path": path.to_string_lossy(),
                        "category": category,
                        "size_bytes": size,
                    }),
                ));
            }
        }
    }
    items.sort_by(|(a, _), (b, _)| natural_cmp(a, b));
    items.into_iter().map(|(_, v)| v).collect()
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
}
