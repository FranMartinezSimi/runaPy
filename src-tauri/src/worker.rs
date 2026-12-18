use crate::env;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
#[cfg(unix)]
use std::os::unix::process::CommandExt;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
#[cfg(windows)]
use tokio::net::TcpStream;
#[cfg(unix)]
use tokio::net::UnixStream;
use tokio::sync::Mutex;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const BASE_WORKER_DEPS: &[&str] = &[
    "duckdb",
    "pandas",
    "polars",
    "pyarrow",
    "matplotlib",
    "jedi",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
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
    #[cfg(unix)]
    socket_path: PathBuf,
    #[cfg(windows)]
    tcp_addr: Mutex<Option<String>>,
    worker_dir: PathBuf,
    next_id: AtomicU64,
}

impl WorkerSupervisor {
    pub fn new(worker_dir: PathBuf) -> Self {
        #[cfg(unix)]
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
            #[cfg(unix)]
            socket_path: sock,
            #[cfg(windows)]
            tcp_addr: Mutex::new(None),
            worker_dir,
            next_id: AtomicU64::new(1),
        }
    }

    async fn is_endpoint_ready(&self) -> bool {
        #[cfg(unix)]
        {
            self.socket_path.exists()
        }
        #[cfg(windows)]
        {
            self.pid.lock().await.is_some() && self.tcp_addr.lock().await.is_some()
        }
    }

    async fn endpoint_display(&self) -> String {
        #[cfg(unix)]
        {
            self.socket_path.to_string_lossy().to_string()
        }
        #[cfg(windows)]
        {
            self.tcp_addr
                .lock()
                .await
                .as_ref()
                .map(|a| format!("tcp://{}", a))
                .unwrap_or_default()
        }
    }

    pub async fn set_cwd(&self, dir: PathBuf) {
        *self.active_cwd.lock().await = Some(dir.clone());
        if self.is_endpoint_ready().await {
            let _ = self
                .rpc_raw("set_cwd", json!({ "path": dir.to_string_lossy() }))
                .await;
        }
    }

    pub fn resolve_uv() -> String {
        env::resolve_uv()
    }

    pub fn find_existing_venv_python(dir: &Path) -> Option<PathBuf> {
        env::find_existing_venv_python(dir)
    }

    pub fn venv_has_worker_deps(venv_python: &Path) -> bool {
        env::venv_has_worker_deps(venv_python)
    }

    pub async fn start(&self) -> Result<WorkerStatus, String> {
        {
            let guard = self.child.lock().await;
            if guard.is_some() {
                drop(guard);
                return Ok(self.status().await);
            }
        }

        #[cfg(unix)]
        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }

        #[cfg(windows)]
        let tcp_addr = {
            let listener = std::net::TcpListener::bind("127.0.0.1:0")
                .map_err(|e| format!("Failed to allocate local TCP port: {}", e))?;
            let port = listener
                .local_addr()
                .map_err(|e| format!("Failed to read local TCP port: {}", e))?
                .port();
            drop(listener);
            let addr = format!("127.0.0.1:{}", port);
            *self.tcp_addr.lock().await = Some(addr.clone());
            addr
        };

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

        #[cfg(unix)]
        cmd.arg("--socket").arg(&self.socket_path);
        #[cfg(windows)]
        cmd.arg("--socket").arg(format!("tcp://{}", tcp_addr));

        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        if let Some(ref cwd) = *self.active_cwd.lock().await {
            if cwd.is_dir() {
                cmd.current_dir(cwd);
            }
        }

        // Put worker in its own POSIX Process Group so SIGINT/SIGKILL cleans all child processes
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

        let child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start worker with '{}': {}", uv_bin, e))?;
        let pid = child.id();

        {
            *self.child.lock().await = Some(child);
            *self.pid.lock().await = Some(pid);
        }

        // Wait up to 25s (first uv sync may take a few seconds) for IPC readiness
        let mut ready = false;
        for _ in 0..250 {
            #[cfg(unix)]
            let ok =
                self.socket_path.exists() && UnixStream::connect(&self.socket_path).await.is_ok();
            #[cfg(windows)]
            let ok = TcpStream::connect(&tcp_addr).await.is_ok();

            if ok {
                ready = true;
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }

        if !ready {
            self.kill().await;
            return Err("Python worker did not respond on local IPC socket.".to_string());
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
        if !self.is_endpoint_ready().await {
            self.start().await?;
        }
        self.rpc_raw(method, params).await
    }

    pub async fn rpc_streaming<F>(
        &self,
        method: &str,
        params: Value,
        on_notification: F,
    ) -> Result<Value, String>
    where
        F: FnMut(&str, Value),
    {
        if !self.is_endpoint_ready().await {
            self.start().await?;
        }
        self.rpc_streaming_raw(method, params, on_notification).await
    }

    async fn rpc_raw(&self, method: &str, params: Value) -> Result<Value, String> {
        self.rpc_streaming_raw(method, params, |_, _| {}).await
    }

    async fn rpc_streaming_raw<F>(
        &self,
        method: &str,
        params: Value,
        mut on_notification: F,
    ) -> Result<Value, String>
    where
        F: FnMut(&str, Value),
    {
        let id = self.next_id.fetch_add(1, Ordering::SeqCst);
        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params,
        });

        #[cfg(unix)]
        let mut stream = UnixStream::connect(&self.socket_path)
            .await
            .map_err(|e| format!("Error connecting to worker socket: {}", e))?;

        #[cfg(windows)]
        let mut stream = {
            let addr = self
                .tcp_addr
                .lock()
                .await
                .clone()
                .ok_or_else(|| "Python worker is not started.".to_string())?;
            TcpStream::connect(&addr)
                .await
                .map_err(|e| format!("Error connecting to worker at {}: {}", addr, e))?
        };

        let mut line = serde_json::to_string(&payload).map_err(|e| e.to_string())?;
        line.push('\n');
        stream
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("Error sending RPC request: {}", e))?;
        stream.flush().await.map_err(|e| e.to_string())?;

        let mut reader = BufReader::new(stream);
        loop {
            let mut resp_line = String::new();
            let n = reader
                .read_line(&mut resp_line)
                .await
                .map_err(|e| format!("Error reading RPC response: {}", e))?;
            if n == 0 {
                return Err("Worker connection closed before sending a response".to_string());
            }
            let trimmed = resp_line.trim();
            if trimmed.is_empty() {
                continue;
            }

            let msg: Value = serde_json::from_str(trimmed)
                .map_err(|e| format!("Invalid JSON from worker: {}", e))?;

            // JSON-RPC 2.0 push notification (no `id` field, has `method`)
            let has_id = msg.get("id").is_some_and(|v| !v.is_null());
            if !has_id {
                if let Some(notif_method) = msg.get("method").and_then(|m| m.as_str()) {
                    let notif_params = msg.get("params").cloned().unwrap_or(Value::Null);
                    on_notification(notif_method, notif_params);
                    continue;
                }
            }

            if let Some(err) = msg.get("error") {
                let err_msg = err
                    .get("message")
                    .and_then(|m| m.as_str())
                    .unwrap_or("Unknown worker error");
                return Err(err_msg.to_string());
            }

            return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
        }
    }

    pub async fn cancel(&self) -> Result<(), String> {
        #[cfg(unix)]
        if let Some(pid) = *self.pid.lock().await {
            unsafe {
                // Send SIGINT to the entire process group (-pid)
                libc::kill(-(pid as i32), libc::SIGINT);
            }
        }
        #[cfg(windows)]
        {
            self.kill().await;
        }
        Ok(())
    }

    pub async fn kill(&self) {
        if let Some(pid) = self.pid.lock().await.take() {
            #[cfg(unix)]
            unsafe {
                libc::kill(-(pid as i32), libc::SIGKILL);
            }
            #[cfg(windows)]
            {
                let mut cmd = Command::new("taskkill");
                cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .creation_flags(CREATE_NO_WINDOW);
                let _ = cmd.status();
            }
        }
        if let Some(mut child) = self.child.lock().await.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        #[cfg(unix)]
        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }
        #[cfg(windows)]
        {
            *self.tcp_addr.lock().await = None;
        }
        *self.worker_pid.lock().await = None;
        *self.python_version.lock().await = None;
    }

    pub async fn status(&self) -> WorkerStatus {
        let pgid = *self.pid.lock().await;
        let py_pid = *self.worker_pid.lock().await;
        let rss_pid = py_pid.or(pgid);
        let (rss_mb, cpu_pct) = {
            #[cfg(unix)]
            {
                pgid.map(Self::read_group_metrics)
                    .unwrap_or_else(|| (rss_pid.map(Self::read_rss_mb).unwrap_or(0.0), 0.0))
            }
            #[cfg(windows)]
            {
                (rss_pid.map(Self::read_rss_mb).unwrap_or(0.0), 0.0)
            }
        };
        let env_label = match self.active_project_dir.lock().await.as_ref() {
            Some(p) => format!(
                "Project: {}",
                p.file_name().and_then(|n| n.to_str()).unwrap_or("local")
            ),
            None => "Base".to_string(),
        };
        WorkerStatus {
            running: pgid.is_some() && self.is_endpoint_ready().await,
            pid: rss_pid,
            python_version: self.python_version.lock().await.clone(),
            rss_mb,
            cpu_pct,
            socket_path: self.endpoint_display().await,
            env_label,
        }
    }

    #[cfg(unix)]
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
        #[cfg(unix)]
        {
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
        #[cfg(windows)]
        {
            let mut cmd = Command::new("tasklist");
            cmd.args(["/FI", &format!("PID eq {}", pid), "/FO", "CSV", "/NH"])
                .stdin(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(CREATE_NO_WINDOW);
            if let Ok(o) = cmd.output() {
                let s = String::from_utf8_lossy(&o.stdout);
                if let Some(mem_col) = s.lines().next().and_then(|line| line.rsplit("\",\"").next())
                {
                    let digits: String = mem_col.chars().filter(|c| c.is_ascii_digit()).collect();
                    if let Ok(kb) = digits.parse::<f64>() {
                        return (kb / 1024.0 * 10.0).round() / 10.0;
                    }
                }
            }
            0.0
        }
    }

    fn uv_async_cmd(uv_bin: &str) -> tokio::process::Command {
        #[allow(unused_mut)]
        let mut cmd = tokio::process::Command::new(uv_bin);
        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        cmd
    }

    pub async fn install_package(&self, pkg: &str) -> Result<String, String> {
        let uv_bin = Self::resolve_uv();
        let active_proj = self.active_project_dir.lock().await.clone();

        let output = if let Some(ref proj) = active_proj {
            if proj.join("pyproject.toml").exists() {
                Self::uv_async_cmd(&uv_bin)
                    .arg("add")
                    .arg("--project")
                    .arg(proj)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Failed running uv add: {}", e))?
            } else if let Some(venv_py) = Self::find_existing_venv_python(proj) {
                Self::uv_async_cmd(&uv_bin)
                    .arg("pip")
                    .arg("install")
                    .arg("--python")
                    .arg(&venv_py)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Failed running uv pip install: {}", e))?
            } else {
                Self::uv_async_cmd(&uv_bin)
                    .arg("add")
                    .arg("--project")
                    .arg(&self.worker_dir)
                    .arg(pkg)
                    .output()
                    .await
                    .map_err(|e| format!("Failed running uv add: {}", e))?
            }
        } else {
            Self::uv_async_cmd(&uv_bin)
                .arg("add")
                .arg("--project")
                .arg(&self.worker_dir)
                .arg(pkg)
                .output()
                .await
                .map_err(|e| format!("Failed running uv add: {}", e))?
        };

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("uv install failed: {}", stderr));
        }

        // Restart worker so newly installed wheels are immediately importable
        self.kill().await;
        self.start().await?;
        Ok(format!("Installed '{}' with uv.", pkg))
    }

    pub async fn bootstrap_existing_venv(&self, project_dir: PathBuf) -> Result<WorkerStatus, String> {
        let uv_bin = Self::resolve_uv();
        let venv_py = Self::find_existing_venv_python(&project_dir)
            .ok_or_else(|| "No Python binary found in .venv or venv".to_string())?;

        let out = Self::uv_async_cmd(&uv_bin)
            .arg("pip")
            .arg("install")
            .arg("--python")
            .arg(&venv_py)
            .args(BASE_WORKER_DEPS)
            .output()
            .await
            .map_err(|e| format!("Failed running uv pip install: {}", e))?;

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("uv pip install failed: {}", err));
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
            let init_out = Self::uv_async_cmd(&uv_bin)
                .arg("init")
                .arg("--bare")
                .arg("--no-readme")
                .arg("--python")
                .arg(&py_ver)
                .current_dir(&project_dir)
                .output()
                .await
                .map_err(|e| format!("Failed running uv init: {}", e))?;
            if !init_out.status.success() {
                let err = String::from_utf8_lossy(&init_out.stderr);
                return Err(format!("uv init failed: {}", err));
            }
        }

        let venv_out = Self::uv_async_cmd(&uv_bin)
            .arg("venv")
            .arg("--python")
            .arg(&py_ver)
            .arg("--allow-existing")
            .current_dir(&project_dir)
            .output()
            .await
            .map_err(|e| format!("Failed running uv venv: {}", e))?;
        if !venv_out.status.success() {
            let err = String::from_utf8_lossy(&venv_out.stderr);
            return Err(format!("uv venv failed: {}", err));
        }

        let add_out = Self::uv_async_cmd(&uv_bin)
            .arg("add")
            .arg("--project")
            .arg(&project_dir)
            .arg("--python")
            .arg(&py_ver)
            .args(BASE_WORKER_DEPS)
            .output()
            .await
            .map_err(|e| format!("Failed installing base dependencies in project: {}", e))?;

        if !add_out.status.success() {
            let err = String::from_utf8_lossy(&add_out.stderr);
            return Err(format!("uv add in project failed: {}", err));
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

        let venv_out = Self::uv_async_cmd(&uv_bin)
            .arg("venv")
            .arg("--python")
            .arg(&py_ver)
            .arg("--clear")
            .current_dir(&target_dir)
            .output()
            .await
            .map_err(|e| format!("Failed running uv venv --clear: {}", e))?;

        if !venv_out.status.success() {
            let err = String::from_utf8_lossy(&venv_out.stderr);
            return Err(format!("Failed to create Python {}: {}", py_ver, err));
        }

        if target_dir.join("pyproject.toml").exists() {
            let sync_out = Self::uv_async_cmd(&uv_bin)
                .arg("sync")
                .arg("--project")
                .arg(&target_dir)
                .arg("--python")
                .arg(&py_ver)
                .output()
                .await
                .map_err(|e| format!("Failed running uv sync: {}", e))?;
            if !sync_out.status.success() {
                let err = String::from_utf8_lossy(&sync_out.stderr);
                return Err(format!("uv sync failed with Python {}: {}", py_ver, err));
            }
        } else if let Some(venv_py) = Self::find_existing_venv_python(&target_dir) {
            let pip_out = Self::uv_async_cmd(&uv_bin)
                .arg("pip")
                .arg("install")
                .arg("--python")
                .arg(&venv_py)
                .args(BASE_WORKER_DEPS)
                .output()
                .await
                .map_err(|e| format!("Failed installing dependencies: {}", e))?;
            if !pip_out.status.success() {
                let err = String::from_utf8_lossy(&pip_out.stderr);
                return Err(format!("uv pip install failed: {}", err));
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
        } else if self.is_endpoint_ready().await {
            // Even when staying on Base env, ALWAYS wipe previous project's RAM & DuckDB state
            let _ = self.rpc_raw("reset", json!({})).await;
        }
    }

    pub fn list_workspace_files(dir: &Path) -> Vec<Value> {
        env::list_workspace_files(dir)
    }
}

impl Drop for WorkerSupervisor {
    fn drop(&mut self) {
        if let Ok(mut pid_guard) = self.pid.try_lock() {
            if let Some(pid) = pid_guard.take() {
                #[cfg(unix)]
                unsafe {
                    libc::kill(-(pid as i32), libc::SIGKILL);
                }
                #[cfg(windows)]
                {
                    let mut cmd = Command::new("taskkill");
                    cmd.args(["/PID", &pid.to_string(), "/T", "/F"])
                        .stdin(Stdio::null())
                        .stdout(Stdio::null())
                        .stderr(Stdio::null())
                        .creation_flags(CREATE_NO_WINDOW);
                    let _ = cmd.status();
                }
            }
        }
        #[cfg(unix)]
        if self.socket_path.exists() {
            let _ = std::fs::remove_file(&self.socket_path);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct TempDir(PathBuf);

    impl TempDir {
        fn new(prefix: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "runa_test_{}_{}",
                prefix,
                uuid::Uuid::new_v4().simple()
            ));
            fs::create_dir_all(&dir).expect("create temp test dir");
            Self(dir)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn find_existing_venv_python_detects_dot_venv() {
        let tmp = TempDir::new("dot_venv");
        let py = tmp.path().join(".venv/bin/python");
        fs::create_dir_all(py.parent().unwrap()).unwrap();
        fs::write(&py, b"").unwrap();

        assert_eq!(WorkerSupervisor::find_existing_venv_python(tmp.path()), Some(py));
    }

    #[test]
    fn find_existing_venv_python_detects_venv_and_prefers_dot_venv() {
        let tmp = TempDir::new("venv_fallback");
        let venv_py = tmp.path().join("venv/bin/python3");
        fs::create_dir_all(venv_py.parent().unwrap()).unwrap();
        fs::write(&venv_py, b"").unwrap();

        assert_eq!(
            WorkerSupervisor::find_existing_venv_python(tmp.path()),
            Some(venv_py)
        );

        let dot_venv_py = tmp.path().join(".venv/bin/python");
        fs::create_dir_all(dot_venv_py.parent().unwrap()).unwrap();
        fs::write(&dot_venv_py, b"").unwrap();

        assert_eq!(
            WorkerSupervisor::find_existing_venv_python(tmp.path()),
            Some(dot_venv_py)
        );
    }

    #[test]
    fn find_existing_venv_python_returns_none_when_absent() {
        let tmp = TempDir::new("no_venv");
        assert_eq!(WorkerSupervisor::find_existing_venv_python(tmp.path()), None);
    }

    #[test]
    fn list_workspace_files_sorts_naturally_and_classifies_categories() {
        let tmp = TempDir::new("workspace_sort");
        for name in [
            "parte_10.csv",
            "parte_2.csv",
            "parte_1.csv",
            "analisis.py",
            "notebook.ipynb",
            "datos.parquet",
            "reporte.html",
            "notas.txt",
        ] {
            fs::write(tmp.path().join(name), b"abc").unwrap();
        }

        let files = WorkerSupervisor::list_workspace_files(tmp.path());
        let names: Vec<&str> = files
            .iter()
            .filter_map(|v| v["name"].as_str())
            .collect();
        assert_eq!(
            names,
            vec![
                "analisis.py",
                "datos.parquet",
                "notas.txt",
                "notebook.ipynb",
                "parte_1.csv",
                "parte_2.csv",
                "parte_10.csv",
                "reporte.html",
            ]
        );

        let by_name = |target: &str| {
            files
                .iter()
                .find(|v| v["name"] == target)
                .expect("file present")
        };
        assert_eq!(by_name("parte_1.csv")["category"], "dataset");
        assert_eq!(by_name("datos.parquet")["category"], "dataset");
        assert_eq!(by_name("analisis.py")["category"], "document");
        assert_eq!(by_name("notebook.ipynb")["category"], "document");
        assert_eq!(by_name("reporte.html")["category"], "export");
        assert_eq!(by_name("notas.txt")["category"], "other");
        assert_eq!(by_name("parte_1.csv")["size_bytes"], 3);
    }

    #[test]
    fn list_workspace_files_ignores_hidden_venv_pycache_and_node_modules() {
        let tmp = TempDir::new("workspace_ignore");
        fs::write(tmp.path().join(".env"), b"SECRET=1").unwrap();
        fs::write(tmp.path().join(".hidden.csv"), b"a,b").unwrap();
        fs::create_dir_all(tmp.path().join(".venv/bin")).unwrap();
        fs::create_dir_all(tmp.path().join("__pycache__")).unwrap();
        fs::create_dir_all(tmp.path().join("node_modules")).unwrap();
        fs::create_dir_all(tmp.path().join("subdir")).unwrap();
        fs::write(tmp.path().join("visible.py"), b"x = 1").unwrap();

        let files = WorkerSupervisor::list_workspace_files(tmp.path());
        assert_eq!(files.len(), 1);
        assert_eq!(files[0]["name"], "visible.py");
        assert_eq!(files[0]["category"], "document");
    }

    #[test]
    fn resolve_uv_returns_non_empty_binary_path() {
        let uv = WorkerSupervisor::resolve_uv();
        assert!(!uv.trim().is_empty());
        assert!(uv.ends_with("uv") || uv.ends_with("uv.exe"));
    }

    #[test]
    fn worker_status_default_and_serialization() {
        let default_status = WorkerStatus::default();
        assert!(!default_status.running);
        assert_eq!(default_status.pid, None);
        assert_eq!(default_status.python_version, None);
        assert_eq!(default_status.rss_mb, 0.0);
        assert_eq!(default_status.cpu_pct, 0.0);
        assert_eq!(default_status.socket_path, "");
        assert_eq!(default_status.env_label, "");

        let status = WorkerStatus {
            running: true,
            pid: Some(4242),
            python_version: Some("3.12.7".to_string()),
            rss_mb: 128.5,
            cpu_pct: 3.2,
            socket_path: "/tmp/pyworkbench-test.sock".to_string(),
            env_label: "Base".to_string(),
        };
        let serialized = serde_json::to_value(&status).expect("serialize WorkerStatus");
        assert_eq!(serialized["running"], true);
        assert_eq!(serialized["pid"], 4242);
        assert_eq!(serialized["python_version"], "3.12.7");
        assert_eq!(serialized["rss_mb"], 128.5);
        assert_eq!(serialized["cpu_pct"], 3.2);
        assert_eq!(serialized["socket_path"], "/tmp/pyworkbench-test.sock");
        assert_eq!(serialized["env_label"], "Base");

        let deserialized: WorkerStatus =
            serde_json::from_value(serialized).expect("deserialize WorkerStatus");
        assert_eq!(deserialized, status);
    }
}
