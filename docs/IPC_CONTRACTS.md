# IPC & Protocol Contracts

Runa has two strict communication boundaries:
1. **Frontend <-> Rust:** Tauri v2 Commands (`invoke`) and Events (`listen` / `emit`).
2. **Rust <-> Python Worker:** Line-delimited **JSON-RPC 2.0** over a Unix Domain Socket (`/tmp/pyworkbench-<uuid>.sock`).

Whenever you add or modify a command, event, or RPC method, update both `src/types.ts` and this document.

---

## 1. Tauri Commands (`src-tauri/src/commands/`)

### Worker & Execution (`commands/worker.rs`)
| Command | Arguments (camelCase in TS) | Returns | Notes |
| :--- | :--- | :--- | :--- |
| `start_worker` | — | `WorkerStatus` | Starts worker if not running; idempotent. |
| `get_worker_status` | — | `WorkerStatus` | Includes aggregated `rss_mb` and `cpu_pct` across PGID. |
| `get_worker_rss` | — | `number` | Current RSS in MB. |
| `run_python` | `{ code: string, cellId?: string, debug?: boolean }` | `ExecutionResult` | Streaming RPC; `debug: true` runs under DAP debugger (`worker-output`, `debug-stopped`, `debug-continued`). |
| `debug_set_breakpoints` | `{ sourceId, lines }` | `{ ok, source_id, lines }` | Registers 1-based breakpoints for a cell ID or file path. |
| `debug_command` | `{ action, expr? }` | `{ ok, ... }` | DAP control (`continue` \| `next` \| `stepIn` \| `stepOut` \| `stop` \| `evaluate`). |
| `debug_state` | — | `{ paused, ... }` | Returns current debugger pause state or registered breakpoints. |
| `run_sql` | `{ sql, outVar, sampleLimit?, outputFormat? }` | `ExecutionResult` | `outputFormat`: `"pandas" \| "polars"`. |
| `fetch_rows` | `{ varName, offset, limit, sortBy?, sortDir? }` | `ExecutionResult` | In-memory sort & pagination without re-running cell. |
| `list_vars` | — | `WorkspaceVar[]` | Normalized via `normalize_vars_result`. |
| `complete_python` | `{ code, line, col }` | `{ items: CompletionItem[] }` | 1-based `line`, 0-based `col`. |
| `lint_python` | `{ code, strict, knownSymbols? }` | `{ diagnostics, engine }` | `engine`: `"ruff" \| "ast" \| "none"`. |
| `hover_python` | `{ code, line, col }` | `{ found, title?, kind?, signature?, doc? }` | Jedi + live RAM DataFrame schema. |
| `format_python` | `{ code }` | `{ ok, code, message? }` | Runs `ruff format`; skips magic cells. |
| `cancel_execution` | — | `()` | Sends `SIGINT` to worker process group. |
| `force_kill_worker` | — | `WorkerStatus` | Sends `SIGKILL` to worker PGID and respawns. |
| `reset_worker_memory` | — | `()` | Clears Python namespace & DuckDB views. |
| `restart_worker` | — | `WorkerStatus` | Kills and starts a fresh worker. |
| `switch_python_version` | `{ pythonVersion }` | `WorkerStatus` | Runs `uv venv --python <ver> --clear` + sync. |
| `install_package` | `{ package }` | `string` | Installs via `uv pip install` into active env. |
| `init_project_env` | `{ pythonVersion? }` | `WorkerStatus` | Creates `.venv` in current `workspace_dir`. |
| `bootstrap_existing_venv` | — | `WorkerStatus` | Installs missing core worker deps into existing `.venv`. |
| `use_base_env` | — | `WorkerStatus` | Switches back to bundled Base environment. |
| `check_project_env` | `{ dir? }` | `{ dir, has_venv, venv_ready, has_pyproject }` | Probes folder `.venv` status. |
| `check_uv_status` | — | `{ installed, version?, path }` | Checks whether `uv` is runnable on the host. |
| `install_uv` | — | `WorkerStatus` | Runs official OS-native `uv` bootstrap installer and starts the worker. |
| `attach_db` | `{ alias, dbType, connStr, readOnly }` | `Value` | Attaches SQLite/Postgres/MySQL/DuckDB. |
| `detach_db` | `{ alias }` | `Value` | Detaches external DB alias. |
| `list_connections` | — | `{ connections: DbConnection[] }` | Lists attached external databases & tables. |

### Documents & Workspace Files (`commands/files.rs`)
| Command | Arguments | Returns | Notes |
| :--- | :--- | :--- | :--- |
| `load_document` | `{ path }` | `DocumentFilePayload` | Parses `.py` (PEP 723) or imports `.ipynb`. |
| `save_document` | `{ path, doc }` | `()` | Writes `.py` or exports `.ipynb`. |
| `read_text_file` | `{ path }` | `string` | Reads raw UTF-8 text for continuous `script` mode (`.py`, `.sql`, `.toml`, `.json`, `.md`, etc.). |
| `parse_document_text` | `{ content }` | `DocumentFilePayload` | Lossless `SCRIPT -> CELLS` in-memory parse via `format.rs`. |
| `serialize_document_text` | `{ doc }` | `string` | Lossless `CELLS -> SCRIPT` in-memory serialization via `format.rs`. |
| `list_system_monospace_fonts` | — | `string[]` | Scans OS font directories for installed monospace / Nerd Fonts + curated defaults. |
| `get_file_mtime` | `{ path }` | `number \| null` | File modification time in ms since Unix epoch (or `null` if missing). |
| `save_text_file` | `{ path, content }` | `()` | Used for standalone HTML report export. |
| `get_workspace_dir` | — | `string` | Active project folder path. |
| `set_workspace_dir` | `{ dir }` | `WorkspaceFile[]` | Updates `cwd`, activates `.venv` if ready, lists files. |
| `list_workspace_files` | `{ dir? }` | `WorkspaceFile[]` | Naturally sorted; hides `.venv`, `__pycache__`, `node_modules`. |
| `create_workspace_file` | `{ name }` | `string` (created path) | Atomic `O_CREAT \| O_EXCL`; single filename inside workspace only. |
| `rename_workspace_file` | `{ oldPath, newName }` | `string` (new path) | Canonicalized workspace boundary check. |
| `delete_workspace_file` | `{ path }` | `()` | Deletes regular files strictly inside workspace only. |

### Terminal PTY (`commands/pty.rs`)
| Command | Arguments | Returns |
| :--- | :--- | :--- |
| `pty_spawn` | `{ cols, rows, cwd? }` | `()` |
| `pty_write` | `{ data }` | `()` |
| `pty_resize` | `{ cols, rows }` | `()` |
| `pty_kill` | — | `()` |

### AI CLI & Language (`commands/ai.rs`)
| Command | Arguments | Returns | Notes |
| :--- | :--- | :--- | :--- |
| `set_app_language` | `{ lang }` | `()` | Rebuilds native OS menu in `"en"` or `"es"`. |
| `ai_detect_clis` | — | `AiCliInfo[]` | Scans cached login-shell `PATH` for `claude`, `codex`, `opencode`, `agy`, `gemini`, `ollama`. |
| `ai_test_cli` | `{ provider, customCommand? }` | `string` | Runs `<bin> --version` (6s timeout) to verify availability. |
| `ai_suggest` | `{ req: AiSuggestRequest }` | `()` | Fetches `ai_context` from worker, spawns sandboxed CLI, streams via events. |
| `ai_cancel` | `{ requestId? }` | `()` | Sends `SIGKILL` to active AI CLI process group. |

---

## 2. Tauri Events (Rust -> Frontend)

| Event | Payload | Emitter | Consumer |
| :--- | :--- | :--- | :--- |
| `menu-action` | `"new" \| "open_folder" \| "open_file" \| "save" \| "save_as" \| "export_ipynb" \| "export_html" \| "toggle_sidebar" \| "toggle_terminal" \| "view_code" \| "view_both" \| "view_result"` | `menu.rs` | `useAppShortcuts.ts` |
| `pty-data` | `string` (UTF-8 chunk) | `pty.rs` | `TerminalPanel.tsx` |
| `pty-exit` | `()` | `pty.rs` | `TerminalPanel.tsx` |
| `ai-chunk` | `{ request_id: string, text: string }` | `ai_cli/mod.rs` | `src/lib/aiEvents.ts` |
| `ai-done` | `{ request_id: string, ok: boolean, text: string, error?: string, provider: string }` | `ai_cli/mod.rs` | `src/lib/aiEvents.ts` |
| `worker-output` | `{ stream: "stdout" \| "stderr", text: string, cell_id?: string }` | `commands/worker.rs` | `useCellExecution.ts` |
| `debug-stopped` | `DebugPausedState` | `commands/worker.rs` | `useDebugger.ts` |
| `debug-continued` | `{ cell_id?: string \| null, file: string }` | `commands/worker.rs` | `useDebugger.ts` |

---

## 3. Worker UDS JSON-RPC 2.0 Protocol (`worker/runa_worker/server.py`)

- **Transport:** `AF_UNIX`, `SOCK_STREAM`, UTF-8 JSON object per line (`\n`-delimited).
- **Strict JSON:** `allow_nan=False` is enforced on every response; `NaN`, `Infinity`, and `-Infinity` must be converted to `None` before serialization.
- **Request envelope:**
  ```json
  { "jsonrpc": "2.0", "id": 1, "method": "run_python", "params": { "code": "x = 1\nx" } }
  ```
- **Success envelope:**
  ```json
  { "jsonrpc": "2.0", "id": 1, "result": { "ok": true, "kind": "value", "value_type": "int", "value_repr": "1", "duration_ms": 0.4, "stdout": "", "stderr": "" } }
  ```
- **Error envelope:**
  ```json
  { "jsonrpc": "2.0", "id": 1, "error": { "code": -32000, "message": "...", "traceback": "..." } }
  ```
- **Supported methods (Protocol `2.0`):** `ping`, `run_python`, `run_sql`, `fetch_rows`, `list_vars`, `complete`, `lint`, `hover`, `format_python`, `ai_context`, `set_cwd`, `attach_db`, `detach_db`, `list_connections`, `reset`, `debug_set_breakpoints`, `debug_command`, `debug_state`.
- **Push notifications (no `"id"` field):** `worker/output`, `debug/stopped`, `debug/continued`.
