# Runa Architecture

This document explains how **Runa** is structured across its three runtimes (**React/TypeScript**, **Rust/Tauri v2**, and **Python/DuckDB Worker**), how state flows between them, and where to place new code.

> Looking for exact command payloads and JSON-RPC schemas? See [`IPC_CONTRACTS.md`](./IPC_CONTRACTS.md).
> Looking for quick rules for AI coding agents? See [`../AGENTS.md`](../AGENTS.md).

---

## 1. High-Level Topology

Runa runs as **two OS processes** (plus short-lived ephemeral subprocesses for on-demand AI CLI suggestions or optional PTY shell):

1. **Native Desktop Shell (Rust + Tauri v2 + OS WebView):**
   - Hosts the React 19 UI in the native system WebView (WebKit on macOS, WebKitGTK on Linux).
   - Owns all privileged OS interactions: file I/O, process supervision, POSIX signals, PTY terminal, native OS menus, and sandboxed AI CLI invocation.
2. **Isolated Python Worker (`worker/main.py` -> `runa_worker`):**
   - Managed by `uv` in either the bundled `Base` environment (`app_data_dir/worker/.venv`) or the active project's `.venv`.
   - Listens on a private Unix Domain Socket (`/tmp/pyworkbench-<uuid>.sock`) using line-delimited JSON-RPC 2.0.
   - Holds the live Python `namespace`, in-memory DuckDB connection (`SqlSession`), Jedi completion/hover, and Ruff linter/formatter.

```mermaid
flowchart TB
    subgraph FE["Frontend — React 19 + CodeMirror 6 + xterm.js"]
        APP["src/App.tsx<br/>Layout & Hook Wiring"]
        HOOKS["src/hooks/*<br/>useCellExecution · useWorkspaceFiles · useTabs<br/>useWorkerLifecycle · useDocumentIO · useAiCli · useAppShortcuts"]
        LIB["src/lib/*<br/>Pure Helpers · i18n (EN/ES) · CM6 Extensions · Ghost Text"]
        COMP["src/components/*<br/>CellsColumn · CodeCellEditor · InspectorPane<br/>DocumentPreviewPane · TerminalPanel · drawers/*"]
        APP --> HOOKS
        APP --> COMP
        HOOKS --> LIB
        COMP --> LIB
    end

    subgraph BE["Backend — Rust (Tauri v2)"]
        LIBRS["src-tauri/src/lib.rs<br/>AppState & Bootstrap"]
        CMDS["src-tauri/src/commands/*<br/>worker · files · ai · pty"]
        SUP["worker.rs<br/>WorkerSupervisor (PGID + UDS)"]
        AICLI["ai_cli/*<br/>Sandboxed CLI Runner (mod · adapters · prompt)"]
        IO["format.rs · env.rs · normalize.rs · menu.rs · pty.rs"]
        LIBRS --> CMDS
        CMDS --> SUP
        CMDS --> AICLI
        CMDS --> IO
    end

    subgraph PY["Worker — Python + DuckDB (uv)"]
        SRV["server.py<br/>AF_UNIX JSON-RPC 2.0 + SIGINT/SIGTERM"]
        ENG["engine.py<br/>WorkerEngine + AST Split + sys.path"]
        SUB["magics.py · serializer.py · sql_engine.py · streaming.py<br/>debugger.py · adapters.py · completion.py · lint.py · hover.py · ai_context.py"]
        SRV --> ENG
        ENG --> SUB
    end

    HOOKS <-->|"Tauri IPC (invoke / listen)"| CMDS
    COMP <-->|"Tauri IPC (invoke / listen)"| CMDS
    SUP <-->|"JSON-RPC 2.0 over UDS"| SRV
```

---

## 2. Frontend Layer (`src/`)

### Design Rules
- **Pure logic lives in `src/lib/`** with zero React or Tauri side effects whenever possible so it can be unit-tested in milliseconds via Vitest (`src/lib/__tests__/`).
- **Stateful workflows live in `src/hooks/`:**
  - `useTabs.ts` — Multi-tab document state (`tabs`, `activeTabId`, `selectTab`, `closeTab`, snapshot sync). All tabs in the same folder share the active Python worker (`0 ms` switch).
  - `useCellExecution.ts` — Cell CRUD (`add`, `delete`, `move`, `duplicate`, `cycleType`, `updateContent`), stale-hash cascade (`computeCellHash`, `isCellStale`), execution (`runCell`, `runStaleCells`, `debug` mode), live `worker-output` streaming, reactive PyPI installs (`handleQuickInstall`), and table pagination (`loadTablePage`, `handleSortColumn`).
  - `useDebugger.ts` — DAP debugger state (`breakpointsByCell`, `debugPaused`, `evalResult`), `debug-stopped` / `debug-continued` listeners, breakpoint toggling, and stepping/evaluation commands (`continue`, `next`, `stepIn`, `stepOut`, `stop`, `evaluate`).
  - `useExternalFileWatch.ts` — Lightweight disk `mtime` polling (window `focus` + 2.5s interval) for non-destructive external file-change reload banners.
  - `useWorkspaceFiles.ts` — Hot workspace refresh (window `focus` + 2.5s lightweight poll while Files drawer or Terminal is open), workspace file CRUD (`create`, `rename`, `delete`), dataset picker, path insertion, and native OS drag-and-drop.
  - `useWorkerLifecycle.ts` — Worker startup, adaptive CPU/RAM metrics polling (`1s` while running, `3.5s` idle), `.venv` setup/bootstrap, Python version switching, RAM reset, and `SIGKILL` recovery.
  - `useDocumentIO.ts` — Open folder, open/save `.py` & `.ipynb`, tab deduplication, memory reset on folder switch, and standalone HTML report export.
  - `useAiCli.ts` — Detects installed local AI CLIs and computes `aiEnabled` + optional terminal quick-launcher state.
  - `useAppShortcuts.ts` — Global keyboard shortcuts (`Cmd+S/O/N/W/B`, ``Ctrl+` ``) and native OS `menu-action` event router.
  - `useResizablePanes.ts` — Drag-resize handles for sidebar drawer, editor/preview split, and bottom terminal dock.
- **Styling (`src/styles/`):**
  `src/styles.css` imports 9 stylesheets in strict cascade order:
  `tokens.css` -> `layout.css` -> `primitives.css` -> `drawers.css` -> `cells.css` -> `preview-inspector.css` -> `terminal.css` -> `editor-cm.css` -> `themes.css`.
  All colors flow through CSS custom properties so the 10 themes in `themes.css` override uniformly.
- **Internationalization (`src/lib/i18n.ts`, `src/lib/locales/{en,es}.ts`):**
  Zero-dependency compile-time-checked dictionaries (`EN` as `const` source of truth, `ES: Record<I18nKey, string>`). Default language is English (`"en"`).

---

## 3. Native Rust Layer (`src-tauri/src/`)

### Module Boundaries
- `lib.rs` (~94 lines): Owns `AppState` (`worker`, `workspace_dir`, `pty`, `ai`), resource-to-`app_data_dir` worker sync on startup, native menu setup, and command registration.
- `commands/`: Thin Tauri `#[tauri::command]` adapters grouped by domain (`worker.rs`, `files.rs`, `ai.rs`, `pty.rs`). Keep business logic out of `commands/`.
- `worker.rs`: `WorkerSupervisor` manages the Python worker subprocess in its own POSIX process group (`setpgid(0, 0)` on Unix / `CREATE_NO_WINDOW` + `taskkill /T /F` on Windows), routes blocking (`rpc`) and streaming (`rpc_streaming`) JSON-RPC 2.0 calls over UDS (Unix) or loopback TCP `127.0.0.1` (Windows), polls `ps -o rss=,%cpu= -g <pgid>`, handles `SIGINT` vs `SIGKILL`, and orchestrates `uv venv` / `uv pip` operations.
- `ai_cli/`:
  - `mod.rs`: `AiCliManager` lifecycle (single active run per session, ephemeral `/tmp/runa-ai-<uuid>` `0700` sandbox dir, `setpgid(0, 0)`, bounded pipe joins, 45s hard timeout, `kill(-pgid, SIGKILL)` on cancel/`Drop`).
  - `adapters.rs`: Cached login-shell `$PATH` resolution (`OnceLock`), CLI discovery (`claude`, `codex`, `opencode`, `agy`, `gemini`, `ollama`), custom command tokenizer, read-only per-provider argument builders, and `test_ai_cli`.
  - `prompt.rs`: Context-budgeted prompt builder, markdown fence & prefix-overlap sanitizer, and Claude `stream-json` delta parser.
- `format.rs`: Lossless parser/serializer for PEP 723 `.py` notebooks (`# /// script` + `# %%` / `# %% [markdown]` / `# %% [sql] out=...`) and bidirectional `.ipynb` v4 converter.
- `normalize.rs`: Normalizes worker JSON responses into flat frontend contracts (`ExecutionResult`, `WorkspaceVar`), resilient against malformed or partial payloads.
- `env.rs`: `uv` discovery, bundled worker copy from read-only `resource_dir/worker` to writable `app_data_dir/worker`, natural Unicode filename sorting, and canonicalized path-guarded workspace file CRUD.
- `menu.rs`: Cross-platform native menu (`en` default / `es` live swap via `set_app_language`), with macOS-only items strictly behind `#[cfg(target_os = "macos")]`.
- `pty.rs`: `PtyManager` using `portable-pty` (`$SHELL -l`, auto-injecting active `.venv/bin` into `PATH` and `VIRTUAL_ENV`).

---

## 4. Python Worker Layer (`worker/runa_worker/`)

- `server.py`: Inverted-thread JSON-RPC 2.0 streaming server over `AF_UNIX` (Unix) or loopback `AF_INET` (Windows). Cell execution runs on the **main thread** (preserving `SIGINT` → `KeyboardInterrupt` and Matplotlib/C-extension safety), while `accept()` and control RPCs (`ping`, `debug_set_breakpoints`, `debug_command`, `debug_state`) run on lightweight daemon threads for `<1 ms` responsiveness even while paused at a breakpoint.
- `engine.py`: `WorkerEngine` owns `self.namespace` (preloaded with `pd`, `duckdb`, `plt`, `display`, and optional `pl`), `SqlSession`, `AdapterRegistry`, `BdbDebugAdapter`, `_last_error`, and `sys.path[0] = os.getcwd()` + `importlib.invalidate_caches()` for hot local `.py` imports.
- `streaming.py`: `StreamingBuffer` captures `stdout`/`stderr` while emitting real-time `worker/output` JSON-RPC 2.0 push notifications (no `"id"`).
- `debugger.py`: Zero-dependency DAP-aligned interactive debugger over stdlib `bdb.Bdb` (`continue`, `next`, `stepIn`, `stepOut`, `stop`, `evaluate`, data-first `locals` with DataFrame dimensions, and clickable `stackFrames`).
- `adapters.py`: Pluggable `OutputAdapter` (`AdapterRegistry`) and `DebugAdapter` protocol boundaries (`PROTOCOL_VERSION = "2.0"`) for standalone reuse (`worker/README.md`).
- `magics.py`: 1:1 line-preserving preprocessor redirecting `!pip` / `%pip` to `uv pip --python <sys.executable>`, executing `!shell` commands in `cwd`, handling `%cd`/`%pwd`, and turning Colab-only `%matplotlib inline` into no-ops.
- `serializer.py`: Converts Pandas/Polars DataFrames, Series, Matplotlib figures (`Agg`), `_repr_html_`, and Python objects into strict JSON (no `NaN`/`Inf`), plus numeric column summary stats (`count`, `mean`, `min`, `max`, `std`).
- `sql_engine.py`: Registers live DataFrames as zero-copy DuckDB views, runs SQL with optional `Sample` row cap, converts outputs to Pandas or Polars, and manages external `ATTACH` databases (`sqlite`, `postgres`, `mysql`, `duckdb`).
- `completion.py`: 4-layer completer (DataFrame columns inside quotes -> navigable workspace/filesystem paths -> Jedi interpreter -> `dir()` fallback).
- `lint.py`: Notebook-aware live linting via `ruff` (with `ast.parse` fallback). Appends trailing `\n` to suppress `W292`, ignores cell-hostile rules (`F401`, `E402`, `W292`, `B018`, `E501`), filters `F821` against both `self.namespace` and frontend-supplied `known_symbols` from earlier cells, and supports configurable strict mode (`E,F,W,B,SIM,UP`) + `ruff format`.
- `hover.py`: Jedi signatures/docstrings + live DataFrame shape/column inspection.
- `ai_context.py`: Privacy-safe, ≤8 KB schema-only RAM snapshot (`dataframes`, `variables`, `duckdb_tables`, `last_error`, `summary`) with **0 data rows** and **0 string contents**.

---

## 5. Planned Architectural Evolutions

1. **Decoupled Frontend Editor Engine (`v0.3.0`):** Separate backing document/file models from view renderers (inspired by VS Code / `rscode`'s `TextFileModel` vs. `EditorPart` split) so plain `.py`, `.sql`, `.json`, `.toml`, and `.md` files open in a continuous CodeMirror 6 buffer while `# %%` / `.ipynb` documents can toggle cleanly between Notebook (cells) and Script (continuous) views.
2. **Typography, Native Instrument UI, Export Wizard & Git (`v0.3.0`):** Bundled fallback monospace font, OS monospace/Nerd Font enumeration, ligatures toggle, dedicated Settings modal (`Cmd+,`), interactive Export Wizard (cell curation + live preview), and lightweight Git status/diff/history.
3. **Security & Distribution (`v0.4.0`):** OS Keychain DB credentials, Tauri native auto-updater (`latest.json`), Homebrew Cask / Winget, and optional interactive charts.
