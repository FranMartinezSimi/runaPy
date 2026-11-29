use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::UnixStream;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerStatus {
    pub running: bool,
    pub pid: Option<u32>,
    pub python_version: Option<String>,
    pub rss_mb: f64,
    pub cpu_pct: f64,
    pub socket_path: String,
    pub env_label: String,
}

pub struct WorkerSupervisor {
    child: Mutex<Option<Child>>,
    pid: Mutex<Option<u32>>,
    worker_pid: Mutex<Option<u32>>,
    python_version: Mutex<Option<String>>,
    active_project_dir: Mutex<Option<PathBuf>>,
    active_cwd: Mutex<Option<PathBuf>>,
    socket_path: PathBuf,
    worker_dir: PathBuf,
    next_id: AtomicU64,
}

impl WorkerSupervisor {
    pub fn new(worker_dir: PathBuf) -> Self {
        let sock = PathBuf::from(format!(
            "/tmp/pyworkbench-{}.sock",
            uuid::Uuid::new_v4().simple()
        ));
        Self {
            child: Mutex::new(None),
            pid: Mutex::new(None),
            worker_pid: Mutex::new(None),
            python_version: Mutex::new(None),
            active_project_dir: Mutex::new(None),
            active_cwd: Mutex::new(None),
            socket_path: sock,
            worker_dir,
            next_id: AtomicU64::new(1),
        }
    }

    pub async fn set_cwd(&self, dir: PathBuf) {
        *self.active_cwd.lock().await = Some(dir.clone());
        if self.socket_path.exists() {
            let _ = self
                .rpc_raw("set_cwd", json!({ "path": dir.to_string_lossy() }))
                .await;
        }
    }

    fn resolve_uv() -> String {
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

    pub async fn start(&self) -> Result<WorkerStatus, String> {
        {
            let guard = self.child.lock().await;
            if guard.is_some() {
                drop(guard);
                return Ok(self.status().await);
            }
        }

        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }

        let uv_bin = Self::resolve_uv();
        let worker_script = self.worker_dir.join("main.py");
        let active_proj = self.active_project_dir.lock().await.clone();

        let mut cmd = if let Some(ref proj) = active_proj {
            if proj.join("pyproject.toml").exists() {
                let mut c = Command::new(&uv_bin);
                c.arg("run")
                    .arg("--project")
                    .arg(proj)
                    .arg("python")
                    .arg(&worker_script);
                c
            } else if let Some(venv_py) = Self::find_existing_venv_python(proj) {
                let mut c = Command::new(&venv_py);
                c.arg(&worker_script);
                c
            } else {
                let mut c = Command::new(&uv_bin);
                c.arg("run")
                    .arg("--project")
                    .arg(&self.worker_dir)
                    .arg("python")
                    .arg(&worker_script);
                c
            }
        } else {
            let mut c = Command::new(&uv_bin);
            c.arg("run")
                .arg("--project")
                .arg(&self.worker_dir)
                .arg("python")
                .arg(&worker_script);
            c
        };

        cmd.arg("--socket")
            .arg(&self.socket_path)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        if let Some(ref cwd) = *self.active_cwd.lock().await {
            if cwd.is_dir() {
                cmd.current_dir(cwd);
            }
        }

        // Put worker in its own POSIX Process Group so SIGINT/SIGKILL cleans all child processes
        unsafe {
            cmd.pre_exec(|| {
                libc::setpgid(0, 0);
                Ok(())
            });
        }

        let child = cmd
            .spawn()
            .map_err(|e| format!("No se pudo iniciar worker con '{}': {}", uv_bin, e))?;
        let pid = child.id();

        {
            *self.child.lock().await = Some(child);
            *self.pid.lock().await = Some(pid);
        }

        // Wait up to 25s (first uv sync may take a few seconds) for UDS readiness
        let mut ready = false;
        for _ in 0..250 {
            if self.socket_path.exists() {
                if UnixStream::connect(&self.socket_path).await.is_ok() {
                    ready = true;
                    break;
                }
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }

        if !ready {
            self.kill().await;
            return Err("El worker Python no respondió en el Unix Domain Socket.".to_string());
        }

        let ping = self.rpc_raw("ping", json!({})).await?;
        let py_ver = ping
            .get("python_version")
            .or_else(|| ping.get("python"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let py_pid = ping
            .get("pid")
            .and_then(|v| v.as_u64())
            .map(|p| p as u32);
        *self.python_version.lock().await = py_ver;
        *self.worker_pid.lock().await = py_pid;

        Ok(self.status().await)
    }

    pub async fn rpc(&self, method: &str, params: Value) -> Result<Value, String> {
        if !self.socket_path.exists() {
            self.start().await?;
        }
        self.rpc_raw(method, params).await
    }

    async fn rpc_raw(&self, method: &str, params: Value) -> Result<Value, String> {

        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params,
        });

        let mut stream = UnixStream::connect(&self.socket_path)
            .await
            .map_err(|e| format!("Error conectando al socket del worker: {}", e))?;

        let mut line = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
        line.push('\n');
        stream
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("Error enviando RPC: {}", e))?;
        stream.flush().await.map_err(|e| e.to_string())?;

        let mut reader = BufReader::new(stream);
        let mut resp_line = String::new();
        reader
            .read_line(&mut resp_line)
            .await
            .map_err(|e| format!("Error leyendo respuesta RPC: {}", e))?;

        let resp: Value = serde_json::from_str(&resp_line)
            .map_err(|e| format!("JSON inválido desde worker: {}", e))?;

        if let Some(err) = resp.get("error") {
            let msg = err
                .get("message")
                .and_then(|m| m.as_str())
                .unwrap_or("Error desconocido en worker");
            return Err(msg.to_string());
        }

        Ok(resp.get("result").cloned().unwrap_or(Value::Null))
    }

    pub async fn cancel(&self) -> Result<(), String> {
        if let Some(pid) = *self.pid.lock().await {
            unsafe {
                // Send SIGINT to the entire process group (-pid)
                libc::kill(-(pid as i32), libc::SIGINT);
            }
        }
        Ok(())
    }

    pub async fn kill(&self) {
        if let Some(pid) = self.pid.lock().await.take() {
            unsafe {
                libc::kill(-(pid as i32), libc::SIGKILL);
            }
        }
        if let Some(mut child) = self.child.lock().await.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }
        *self.worker_pid.lock().await = None;
        *self.python_version.lock().await = None;
    }

    pub async fn status(&self) -> WorkerStatus {
        let pgid = *self.pid.lock().await;
        let py_pid = *self.worker_pid.lock().await;
        let rss_pid = py_pid.or(pgid);
        let (rss_mb, cpu_pct) = pgid
            .map(Self::read_group_metrics)
            .unwrap_or_else(|| (rss_pid.map(Self::read_rss_mb).unwrap_or(0.0), 0.0));
        let env_label = match self.active_project_dir.lock().await.as_ref() {
            Some(p) => format!(
                "Proyecto: {}",
                p.file_name().and_then(|n| n.to_str()).unwrap_or("local")
            ),
            None => "Base".to_string(),
        };
        WorkerStatus {
            running: pgid.is_some() && self.socket_path.exists(),
            pid: rss_pid,
            python_version: self.python_version.lock().await.clone(),
            rss_mb,
            cpu_pct,
            socket_path: self.socket_path.to_string_lossy().to_string(),
            env_label,
        }
    }

    fn read_group_metrics(pgid: u32) -> (f64, f64) {
        let out = Command::new("ps")
            .args(["-o", "rss=,%cpu=", "-g", &pgid.to_string()])
            .output();
        if let Ok(o) = out {
            let s = String::from_utf8_lossy(&o.stdout);
            let mut total_kb = 0.0_f64;
            let mut total_cpu = 0.0_f64;
            for line in s.lines() {
                let mut parts = line.split_whitespace();
                if let (Some(rss_s), Some(cpu_s)) = (parts.next(), parts.next()) {
                    if let Ok(kb) = rss_s.parse::<f64>() {
                        total_kb += kb;
                    }
                    if let Ok(cpu) = cpu_s.parse::<f64>() {
                        total_cpu += cpu;
                    }
                }
            }
            if total_kb > 0.0 {
                return (
                    (total_kb / 1024.0 * 10.0).round() / 10.0,
                    (total_cpu * 10.0).round() / 10.0,
                );
            }
        }
        (Self::read_rss_mb(pgid), 0.0)
    }

    fn read_rss_mb(pid: u32) -> f64 {
        let out = Command::new("ps")
            .args(["-o", "rss=", "-p", &pid.to_string()])
            .output();
        if let Ok(o) = out {
            let s = String::from_utf8_lossy(&o.stdout);
            if let Ok(kb) = s.trim().parse::<f64>() {
                return (kb / 1024.0 * 10.0).round() / 10.0;
            }
        }
        0.0
    }

    pub async fn install_package(&self, pkg: &str) -> Result<String, String> {
        let uv_bin = Self::resolve_uv();
        let active_proj = self.active_project_dir.lock().await.clone();

        let output = if let Some(ref proj) = active_proj {
            if proj.join("pyproject.toml").exists() {
                tokio::process::Command::new(&uv_bin)
                    .arg("add")
                    .arg("--project")
                    .arg(proj)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Error ejecutando uv add: {}", e))?
            } else if let Some(venv_py) = Self::find_existing_venv_python(proj) {
                tokio::process::Command::new(&uv_bin)
                    .arg("pip")
                    .arg("install")
                    .arg("--python")
                    .arg(&venv_py)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Error ejecutando uv pip install: {}", e))?
            } else {
                tokio::process::Command::new(&uv_bin)
                    .arg("add")
                    .arg("--project")
                    .arg(&self.worker_dir)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Error ejecutando uv add: {}", e))?
            }
        } else {
            tokio::process::Command::new(&uv_bin)
                .arg("add")
                .arg("--project")
                .arg(&self.worker_dir)
                .arg(pkg)
                .output()
                .await
                .map_err(|e| format!("Error ejecutando uv add: {}", e))?
        };

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Instalación con uv falló: {}", stderr));
        }

        // Restart worker so newly installed wheels are immediately importable
        self.kill().await;
        self.start().await?;
        Ok(format!("Paquete '{}' instalado con uv.", pkg))
    }

    pub async fn bootstrap_existing_venv(&self, project_dir: PathBuf) -> Result<WorkerStatus, String> {
        let uv_bin = Self::resolve_uv();
        let venv_py = Self::find_existing_venv_python(&project_dir)
            .ok_or_else(|| "No se encontró un binario python en .venv o venv".to_string())?;

        let out = tokio::process::Command::new(&uv_bin)
            .arg("pip")
            .arg("install")
            .arg("--python")
            .arg(&venv_py)
            .args(["duckdb", "pandas", "polars", "pyarrow", "matplotlib", "jedi"])
            .output()
            .await
            .map_err(|e| format!("Error ejecutando uv pip install: {}", e))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("uv pip install falló: {}", err));
        }

        *self.active_project_dir.lock().await = Some(project_dir.clone());
        self.kill().await;
        let status = self.start().await?;
        let _ = self
            .rpc("set_cwd", json!({ "path": project_dir.to_string_lossy() }))
            .await;
        Ok(status)
    }

    pub async fn init_project_env(
        &self,
        project_dir: PathBuf,
        python_version: Option<String>,
    ) -> Result<WorkerStatus, String> {
        let uv_bin = Self::resolve_uv();
        let py_ver = python_version.unwrap_or_else(|| "3.12".to_string());

        if !project_dir.join("pyproject.toml").exists() {
            let init_out = tokio::process::Command::new(&uv_bin)
                .arg("init")
                .arg("--bare")
                .arg("--no-readme")
                .arg("--python")
                .arg(&py_ver)
                .current_dir(&project_dir)
                .output()
                .await
                .map_err(|e| format!("Error ejecutando uv init: {}", e))?;
            if !init_out.status.success() {
                let err = String::from_utf8_lossy(&init_out.stderr);
                return Err(format!("uv init falló: {}", err));
            }
        }

        let venv_out = tokio::process::Command::new(&uv_bin)
            .arg("venv")
            .arg("--python")
            .arg(&py_ver)
            .arg("--allow-existing")
            .current_dir(&project_dir)
            .output()
            .await
            .map_err(|e| format!("Error ejecutando uv venv: {}", e))?;
        if !venv_out.status.success() {
            let err = String::from_utf8_lossy(&venv_out.stderr);
            return Err(format!("uv venv falló: {}", err));
        }

        let add_out = tokio::process::Command::new(&uv_bin)
            .arg("add")
            .arg("--project")
            .arg(&project_dir)
            .arg("--python")
            .arg(&py_ver)
            .args(["duckdb", "pandas", "polars", "pyarrow", "matplotlib", "jedi"])
            .output()
            .await
            .map_err(|e| format!("Error instalando dependencias base en proyecto: {}", e))?;

        if !add_out.status.success() {
            let err = String::from_utf8_lossy(&add_out.stderr);
            return Err(format!("uv add en proyecto falló: {}", err));
        }

        *self.active_project_dir.lock().await = Some(project_dir.clone());
        self.kill().await;
        let status = self.start().await?;
        let _ = self
            .rpc("set_cwd", json!({ "path": project_dir.to_string_lossy() }))
            .await;
        Ok(status)
    }

    pub async fn use_base_env(&self) -> Result<WorkerStatus, String> {
        let was_project = self.active_project_dir.lock().await.take().is_some();
        if was_project {
            self.kill().await;
            return self.start().await;
        }
        Ok(self.status().await)
    }

    pub async fn switch_python_version(&self, py_ver: String) -> Result<WorkerStatus, String> {
        let uv_bin = Self::resolve_uv();
        let target_dir = self
            .active_project_dir
            .lock()
            .await
            .clone()
            .unwrap_or_else(|| self.worker_dir.clone());

        self.kill().await;

        let venv_out = tokio::process::Command::new(&uv_bin)
            .arg("venv")
            .arg("--python")
            .arg(&py_ver)
            .arg("--clear")
            .current_dir(&target_dir)
            .output()
            .await
            .map_err(|e| format!("Error ejecutando uv venv --clear: {}", e))?;

        if !venv_out.status.success() {
            let err = String::from_utf8_lossy(&venv_out.stderr);
            return Err(format!("No se pudo crear Python {}: {}", py_ver, err));
        }

        if target_dir.join("pyproject.toml").exists() {
            let sync_out = tokio::process::Command::new(&uv_bin)
                .arg("sync")
                .arg("--project")
                .arg(&target_dir)
                .arg("--python")
                .arg(&py_ver)
                .output()
                .await
                .map_err(|e| format!("Error ejecutando uv sync: {}", e))?;
            if !sync_out.status.success() {
                let err = String::from_utf8_lossy(&sync_out.stderr);
                return Err(format!("uv sync falló con Python {}: {}", py_ver, err));
            }
        } else if let Some(venv_py) = Self::find_existing_venv_python(&target_dir) {
            let pip_out = tokio::process::Command::new(&uv_bin)
                .arg("pip")
                .arg("install")
                .arg("--python")
                .arg(&venv_py)
                .args(["duckdb", "pandas", "polars", "pyarrow", "matplotlib", "jedi"])
                .output()
                .await
                .map_err(|e| format!("Error instalando dependencias: {}", e))?;
            if !pip_out.status.success() {
                let err = String::from_utf8_lossy(&pip_out.stderr);
                return Err(format!("uv pip install falló: {}", err));
            }
        }

        self.start().await
    }

    pub async fn maybe_use_project_env(&self, dir: &Path) {
        let venv_py = Self::find_existing_venv_python(dir);
        let ready_env = match venv_py {
            Some(ref py) if Self::venv_has_worker_deps(py) => Some(dir.to_path_buf()),
            _ => None,
        };
        let current = self.active_project_dir.lock().await.clone();
        if current != ready_env {
            *self.active_project_dir.lock().await = ready_env;
            self.kill().await;
            let _ = self.start().await;
        } else if self.socket_path.exists() {
            // Even when staying on Base env, ALWAYS wipe previous project's RAM & DuckDB state
            let _ = self.rpc_raw("reset", json!({})).await;
        }
    }

    pub fn list_workspace_files(dir: &Path) -> Vec<Value> {
        let mut items = Vec::new();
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
                        "csv" | "parquet" | "xlsx" | "json" | "tsv" | "sqlite" | "db" | "duckdb" => "dataset",
                        "py" | "ipynb" => "document",
                        "pdf" | "html" | "png" | "svg" => "export",
                        _ => "other",
                    };
                    let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                    items.push(json!({
                        "name": name,
                        "path": path.to_string_lossy(),
                        "category": category,
                        "size_bytes": size,
                    }));
                }
            }
        }
        items
    }
}

impl Drop for WorkerSupervisor {
    fn drop(&mut self) {
        if let Ok(mut pid_guard) = self.pid.try_lock() {
            if let Some(pid) = pid_guard.take() {
                unsafe {
                    libc::kill(-(pid as i32), libc::SIGKILL);
                }
            }
        }
        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }
    }
}
