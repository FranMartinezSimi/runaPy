use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

struct PtySession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

pub struct PtyManager {
    session: Mutex<Option<PtySession>>,
}

impl PtyManager {
    pub fn new() -> Self {
        Self {
            session: Mutex::new(None),
        }
    }

    pub fn spawn(
        &self,
        app: AppHandle,
        cols: u16,
        rows: u16,
        cwd: &Path,
    ) -> Result<(), String> {
        self.kill();

        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: rows.max(4),
                cols: cols.max(20),
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("No se pudo abrir PTY: {}", e))?;

        #[cfg(windows)]
        let (shell, mut cmd) = {
            let shell = std::env::var("COMSPEC")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| "powershell.exe".to_string());
            // Prefer PowerShell when available for a modern interactive shell
            let chosen = if Path::new("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
                .is_file()
            {
                "powershell.exe".to_string()
            } else {
                shell
            };
            let cmd = CommandBuilder::new(&chosen);
            (chosen, cmd)
        };

        #[cfg(not(windows))]
        let (shell, mut cmd) = {
            let shell = std::env::var("SHELL")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| "/bin/zsh".to_string());
            let mut cmd = CommandBuilder::new(&shell);
            // Interactive login shell so ~/.zprofile / ~/.zshrc / Homebrew / uv / CLIs are in PATH
            if shell.ends_with("zsh") || shell.ends_with("bash") {
                cmd.args(["-l", "-i"]);
            } else {
                cmd.arg("-l");
            }
            (shell, cmd)
        };

        if cwd.is_dir() {
            cmd.cwd(cwd);
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");

        // Prepend project .venv/Scripts (Windows) or .venv/bin (Unix) if present
        #[cfg(windows)]
        let (venv_dir, bin_subdir, path_sep) = {
            let dir = if cwd.join(".venv").join("Scripts").is_dir() {
                Some(cwd.join(".venv"))
            } else if cwd.join("venv").join("Scripts").is_dir() {
                Some(cwd.join("venv"))
            } else {
                None
            };
            (dir, "Scripts", ";")
        };

        #[cfg(not(windows))]
        let (venv_dir, bin_subdir, path_sep) = {
            let dir = if cwd.join(".venv").join("bin").is_dir() {
                Some(cwd.join(".venv"))
            } else if cwd.join("venv").join("bin").is_dir() {
                Some(cwd.join("venv"))
            } else {
                None
            };
            (dir, "bin", ":")
        };

        if let Some(venv) = venv_dir {
            let venv_bin = venv.join(bin_subdir);
            let current_path = std::env::var("PATH").unwrap_or_default();
            cmd.env(
                "PATH",
                format!("{}{}{}", venv_bin.to_string_lossy(), path_sep, current_path),
            );
            cmd.env("VIRTUAL_ENV", venv.to_string_lossy().to_string());
        }

        let child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("No se pudo iniciar shell {}: {}", shell, e))?;
        drop(pair.slave);

        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("No se pudo clonar lector PTY: {}", e))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("No se pudo abrir escritor PTY: {}", e))?;

        {
            let mut guard = self.session.lock().map_err(|e| e.to_string())?;
            *guard = Some(PtySession {
                master: pair.master,
                writer,
                child,
            });
        }

        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let text = String::from_utf8_lossy(&buf[..n]).to_string();
                        let _ = app.emit("pty-data", text);
                    }
                    Err(_) => break,
                }
            }
            let _ = app.emit("pty-exit", ());
        });

        Ok(())
    }

    pub fn write(&self, data: &str) -> Result<(), String> {
        let mut guard = self.session.lock().map_err(|e| e.to_string())?;
        if let Some(sess) = guard.as_mut() {
            sess.writer
                .write_all(data.as_bytes())
                .map_err(|e| format!("Error escribiendo al PTY: {}", e))?;
            let _ = sess.writer.flush();
        }
        Ok(())
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<(), String> {
        let guard = self.session.lock().map_err(|e| e.to_string())?;
        if let Some(sess) = guard.as_ref() {
            sess.master
                .resize(PtySize {
                    rows: rows.max(4),
                    cols: cols.max(20),
                    pixel_width: 0,
                    pixel_height: 0,
                })
                .map_err(|e| format!("Error redimensionando PTY: {}", e))?;
        }
        Ok(())
    }

    pub fn kill(&self) {
        if let Ok(mut guard) = self.session.lock() {
            if let Some(mut sess) = guard.take() {
                let _ = sess.child.kill();
                let _ = sess.child.wait();
            }
        }
    }
}

impl Drop for PtyManager {
    fn drop(&mut self) {
        self.kill();
    }
}
