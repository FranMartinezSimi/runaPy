# Changelog

All notable changes to **Runa** are documented in this file.

## [v0.1.2] — 2026-12-12

### Added
- **Native Windows x64 support** (`.exe` NSIS & `.msi` installers):
  - Loopback TCP (`127.0.0.1`) JSON-RPC 2.0 transport alongside Unix Domain Sockets on macOS/Linux.
  - Cross-platform `ai_cli` sandbox (`std::env::temp_dir()`, `CREATE_NO_WINDOW`, `taskkill /T /F`, `;`-delimited `PATH` with `.exe`/`.cmd`/`.bat` discovery).
  - PowerShell / `COMSPEC` PTY terminal with automatic `.venv\Scripts` injection and `uv.exe` / `ruff.exe` resolution.
  - Automated CI testing (`windows-latest` + `ubuntu-22.04` + `macos-latest`) and Windows release bundling.
- **macOS Developer ID Signing & Apple Notarization:** official `aarch64` and `x64` `.dmg` installers now open with zero Gatekeeper warnings.
- **Portable Linux `.tar.gz` bundle:** includes `runa` launcher, `worker/`, icon, and `install.sh` (`.desktop` entry) for Arch, Fedora, NixOS, and any Linux distribution alongside `.AppImage` and `.deb`.
- **Recursive workspace file discovery:** files and datasets inside subdirectories (e.g., `datasets/creditcard.csv`, `src/config.py`) now appear automatically in the sidebar (up to depth 4, skipping `.venv`, `venv`, `node_modules`, `__pycache__`, `target`, `dist`), generating valid relative DuckDB SQL queries (`FROM 'datasets/...'`) without resetting RAM when opening nested `.py` files.
- **Plain `.py` & standard `# %%` support:** opening regular Python scripts without `# %%` cell markers (e.g., `config.py`, `utils.py`) or VS Code/Jupytext `# %%` / `# %% [markdown]` files now loads all code cleanly instead of opening empty.
- **Contributor & AI agent documentation:** added `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/IPC_CONTRACTS.md`, `docs/CONTRIBUTING.md`, and internal architecture SVGs.

### Fixed
- **Integrated terminal input & focus:** lazily initializes `@xterm/xterm` only once visible (never inside `display: none`), resolves computed monospace font family, awaits `pty-data` / `pty-exit` before spawning, forces focus on click/re-open, and stops global shortcuts from hijacking `Ctrl+W/N/B/S/O` while typing in the shell.

## [v0.1.1] — 2026-12-11

### Added
- Full **English (default) / Spanish** i18n across the UI and native OS menus (`menu.rs`).
- On-demand local AI CLI text shadowing (`Alt+\`) and single-line ephemeral prompt (`Cmd+K` / `✦`) supporting `claude`, `codex`, `opencode`, `agy`, `gemini`, `ollama`, and custom `stdin -> stdout` commands with zero data rows sent.
- Workspace file CRUD (inline create, rename, and 2-click delete confirmation) confined to the active workspace.
- Notebook-aware live **Ruff** diagnostics (with configurable strict mode and `Shift+Alt+F` formatting) and VS Code-style **Jedi** hover tooltips.
- Multi-tab workspace sharing a single persistent Python/DuckDB worker (`0 ms` tab switch).
- Modular 3-layer architecture refactor across React hooks, 9-layer CSS cascade, Rust `commands/` & `ai_cli/`, and `worker/runa_worker/` with 222+ automated tests.

## [v0.1.0] — 2026-11-29

### Added
- Initial MVP release: Tauri v2 (Rust) + React 19 / CodeMirror 6 + isolated Python/DuckDB worker over Unix Domain Sockets (`uv`-managed environments, PEP 723 `.py` format, `.ipynb` import/export, standalone HTML export, POSIX process-group supervisor, integrated PTY terminal, and 10 themes).
