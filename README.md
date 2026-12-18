<div align="center">
  <img src="./public/runa-logo.png" alt="Runa" width="84" height="84" />
  <h1>Runa</h1>
  <p><strong>English</strong> · <a href="./README.es.md">Español</a></p>
  <p><strong>Write code. Read answers instantly.</strong></p>
  <p>
    A lightweight, sub-second, <em>local-first</em> desktop workbench for
    <strong>Python</strong>, <strong>SQL (DuckDB)</strong>, and <strong>Markdown + LaTeX</strong>,
    built with <strong>Tauri v2 (Rust)</strong>, <strong>React 19 / CodeMirror 6</strong>, and an
    <strong>isolated Python worker managed by <code>uv</code></strong>.
  </p>
  <p>
    <a href="https://github.com/FranMartinezSimi/runaPy/actions/workflows/ci.yml"><img src="https://github.com/FranMartinezSimi/runaPy/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/FranMartinezSimi/runaPy/releases"><img src="https://img.shields.io/github/v/release/FranMartinezSimi/runaPy?include_prereleases&style=flat-square&label=Release&color=3b82f6" alt="Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue?style=flat-square&logo=gnu&logoColor=white" alt="License: GPL-3.0" /></a>
    <img src="https://img.shields.io/badge/Tests-233%20passing-10b981?style=flat-square" alt="233 tests passing" />
    <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS (Signed & Notarized)" />
    <img src="https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows11&logoColor=white" alt="Windows x64" />
    <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black" alt="Linux x64" />
  </p>
  <p>
    <img src="https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/Tauri-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri" />
    <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Python-3670A0?style=for-the-badge&logo=python&logoColor=ffdd54" alt="Python" />
    <img src="https://img.shields.io/badge/DuckDB-FFF000?style=for-the-badge&logo=duckdb&logoColor=black" alt="DuckDB" />
    <img src="https://img.shields.io/badge/uv-DE5FE9?style=for-the-badge&logo=uv&logoColor=white" alt="uv" />
    <img src="https://img.shields.io/badge/Ruff-D7FF64?style=for-the-badge&logo=ruff&logoColor=black" alt="Ruff" />
    <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  </p>
  <p>
    <code>3.8–7.9 MiB installers</code> · <code>No Electron</code> · <code>No Jupyter / ZeroMQ</code> · <code>EN / ES</code> · <code>100% Local</code>
  </p>
  <br />
  <img src="./docs/screenshots/workbench-terminal.png" alt="Runa Workbench — Python, DuckDB SQL, Live Document View & Integrated PTY Terminal" width="960" />
</div>

<details>
  <summary><strong>More screenshots (Packages, Settings &amp; Local CLI, Live RAM, Ruff &amp; DuckDB SQL)</strong></summary>
  <br />
  <table>
    <tr>
      <td width="50%" align="center">
        <img src="./docs/screenshots/packages-uv.png" alt="uv PyPI Package Manager" /><br />
        <sub><strong>Curated Data Science Packages (<code>uv · PyPI</code>)</strong></sub>
      </td>
      <td width="50%" align="center">
        <img src="./docs/screenshots/settings-cli.png" alt="Settings, Themes, Ruff Strict & Local AI CLI" /><br />
        <sub><strong>Settings, Themes, Strict Ruff &amp; Local AI CLI Setup</strong></sub>
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <img src="./docs/screenshots/welcome-memory.png" alt="Welcome Screen & Live Variables in RAM" /><br />
        <sub><strong>Clean Start &amp; Live Variables in RAM</strong></sub>
      </td>
      <td width="50%" align="center">
        <img src="./docs/screenshots/ruff-diagnostics.png" alt="Live Ruff Diagnostics & Inline Traceback" /><br />
        <sub><strong>Notebook-Aware Live Ruff &amp; Inline Error Console</strong></sub>
      </td>
    </tr>
    <tr>
      <td colspan="2" align="center">
        <img src="./docs/screenshots/sql-duckdb-cell.png" alt="Zero-Copy DuckDB SQL Cell" width="680" /><br />
        <sub><strong>Zero-Copy DuckDB SQL Cell Querying Nested <code>datasets/</code></strong></sub>
      </td>
    </tr>
  </table>
</details>

---

## Table of Contents

1. [What is Runa and why does it exist?](#what-is-runa-and-why-does-it-exist)
2. [Design Philosophy & Architectural Decisions](#design-philosophy--architectural-decisions)
3. [Low-Level Architecture](#low-level-architecture)
4. [Inside Runa's Custom Notebook Engine (No Jupyter, No ZeroMQ)](#inside-runas-custom-notebook-engine-no-jupyter-no-zeromq)
5. [How Each Subsystem Works](#how-each-subsystem-works)
   - [5.1 Python + DuckDB Worker over Unix Domain Socket](#51-python--duckdb-worker-over-unix-domain-socket)
   - [5.2 Rust Process Supervisor (POSIX Process Groups)](#52-rust-process-supervisor-posix-process-groups)
   - [5.3 File Formats: `.py` (PEP 723), `.ipynb`, and HTML](#53-file-formats-py-pep-723-ipynb-and-html)
   - [5.4 Virtual Environments (`.venv` via `uv`) & Memory Isolation](#54-virtual-environments-venv-via-uv--memory-isolation)
   - [5.5 Colab / Jupyter Compatibility (`!pip`, `%magics`)](#55-colab--jupyter-compatibility-pip-magics)
   - [5.6 CodeMirror 6 Editor, Live Ruff, Jedi Hover & Path Helper](#56-codemirror-6-editor-live-ruff-jedi-hover--path-helper)
   - [5.7 On-Demand Suggestions via Your Local AI CLI](#57-on-demand-suggestions-via-your-local-ai-cli)
   - [5.8 Real Integrated Terminal (Native PTY)](#58-real-integrated-terminal-native-pty)
6. [Interface & Workflow](#interface--workflow)
7. [Keyboard Shortcuts](#keyboard-shortcuts)
8. [Technical Comparison](#technical-comparison)
9. [Local Development, Tests & Building](#local-development-tests--building)
10. [Roadmap](#roadmap)

---

## What is Runa and why does it exist?

**Runa** was born out of everyday friction in Data Science, teaching, and local Python exploration:

- Spinning up **JupyterLab** or **VS Code + Jupyter extension + Conda** just to inspect a CSV, run an analytical SQL query, or execute a class notebook costs hundreds of megabytes of idle RAM, slow cold starts, hung ZeroMQ kernels, and JSON `.ipynb` files that are painful to review in `git diff`.
- Tools like **RunJS** proved that a **code on the left + live document output on the right** workflow is drastically faster to iterate in—yet there was no native, low-overhead equivalent tailored to **Python + analytical SQL (DuckDB) + Markdown/LaTeX narratives**.

**Runa solves this directly:**
- A **~13.6 MiB** native bundle (**7.0 MiB `.dmg`** on Apple Silicon) backed by the OS WebView (WebKit on macOS / WebKitGTK on Linux) instead of bundling Chromium.
- A **live Document View** on the right (full top-to-bottom report with tables, Matplotlib charts, sandboxed HTML outputs, and KaTeX equations) paired with a **numbered cell editor** on the left.
- **Embedded DuckDB** with *zero-copy* access to in-memory DataFrames and direct queries over `.csv`, `.parquet`, `.xlsx`, and external databases (`SQLite`, `PostgreSQL`, `MySQL`).
- **Explicit per-project `.venv` environments** managed with `uv`—no hidden global state or dependency collisions.

---

## Design Philosophy & Architectural Decisions

| Principle | Choice in Runa | Why |
| :--- | :--- | :--- |
| **No Electron** | **Tauri v2 (Rust)** + native WebView | Shrinks installer size from ~350 MiB to **7.0 MiB** and slashes idle memory usage by an order of magnitude. |
| **No Jupyter / ZeroMQ** | Custom Python worker over **Unix Domain Socket (JSON-RPC 2.0)** | Drops `ipykernel`, `pyzmq`, open TCP ports, and handshake overhead. Direct local kernel-socket IPC. |
| **Human- & Git-friendly files** | Native `.py` format with **PEP 723** header + `# %%` markers | Every Runa document is a valid Python script with clean `git diff`, while still importing/exporting `.ipynb` seamlessly. |
| **No phantom state** | Strict memory reset when switching project folders + shared project worker across tabs | Prevents stale variables from another project leaking into RAM while keeping tab switching at `0 ms`. |
| **Unix composition over bloated AI** | **Real PTY terminal** + **on-demand suggestions (`Alt+\` / `Cmd+K`)** delegated to your local CLI | Zero API keys, zero embedded models, zero chat sidebars: use your full CLI agent (`claude`, `codex`, `opencode`, `agy`, `gemini`) in the terminal, or summon single-shot ghost text inside a cell using your real RAM schema. |
| **Editor vs. Report separation** | Quick numeric stats (`mean/min/max/std`) and console stay inside the editor; Document View remains clean | Keeps the report readable and export-ready without debug clutter. |

---

## Low-Level Architecture

```mermaid
flowchart LR
    subgraph UI["Frontend — React 19 + TypeScript + Native WebView"]
        CM["CodeMirror 6<br/>Python · DuckDB SQL · Markdown · Ghost Text"]
        DOC["Document View & Inspector<br/>Tables · Matplotlib PNG · Sandboxed HTML · KaTeX"]
        TERM["TerminalPanel<br/>xterm.js + FitAddon"]
    end

    subgraph RUST["Native Backend — Rust (Tauri v2)"]
        CMD["Tauri Commands & Native Menu (EN / ES)"]
        FMT["format.rs<br/>PEP 723 .py ↔ .ipynb ↔ HTML"]
        SUP["worker.rs — WorkerSupervisor<br/>POSIX Process Group (setpgid)<br/>ps -g metrics · SIGINT / SIGKILL"]
        PTY["pty.rs — PtyManager<br/>portable-pty ($SHELL -l + .venv)"]
        AICLI["ai_cli.rs — AiCliManager<br/>Sandboxed local CLIs in /tmp (stdin → stdout)"]
    end

    subgraph PY["Isolated Process — Python Worker (uv)"]
        RPC["JSON-RPC 2.0 Server<br/>Unix Domain Socket (/tmp/pyworkbench-*.sock)"]
        EXEC["AST Split + Magic Preprocessor<br/>!pip → uv pip · %magics · Matplotlib Agg"]
        NS["In-Memory Namespace<br/>Pandas · Polars · PyArrow · scikit-learn"]
        DUCK["DuckDB In-Memory<br/>Zero-copy DataFrames · CSV/Parquet/XLSX · ATTACH DB"]
        JEDI["Jedi + Ruff<br/>Completion · Live Lint · Hover · ai_context"]
    end

    UI <-->|"Tauri IPC (invoke / events)"| CMD
    CMD --> FMT
    CMD --> SUP
    CMD --> AICLI
    TERM <-->|"pty_write / pty-data"| PTY
    SUP <-->|"JSON-RPC 2.0 over UDS"| RPC
    RPC --> EXEC
    RPC --> JEDI
    EXEC <--> NS
    EXEC <--> DUCK
    NS <-->|"Zero-copy Arrow/Pandas"| DUCK
```

### Cell Execution Flow
1. Press `Cmd+Enter` (or `Shift+Enter` to run and advance) on a cell.
2. Any preceding executable cells marked `stale` run automatically in order first to prevent out-of-order `NameError` surprises.
3. The frontend invokes `run_python` or `run_sql` over Tauri IPC to Rust (`src-tauri/src/lib.rs`).
4. `WorkerSupervisor` (`src-tauri/src/worker.rs`) sends a JSON-RPC 2.0 request over the Unix Domain Socket to the active Python worker.
5. `runa_worker` executes the code with isolated `stdout`/`stderr` capture (never corrupting the IPC stream), captures Matplotlib figures as PNG base64, detects rich outputs (`DataFrame`, `Series`, `_repr_html_`, scalars), and computes summary numeric statistics for tables.
6. Rust normalizes the payload and returns it to React, updating in sync:
   - The cell's inline console strip and numeric summary table.
   - The **Document View** block (with synchronized scroll) and the **Inspector** (with real in-memory sorting & pagination via `fetch_rows`).
   - The **Variables in RAM** drawer and live DuckDB SQL autocomplete schema.

---

## Inside Runa's Custom Notebook Engine (No Jupyter, No ZeroMQ)

Traditional notebook apps ship a heavy web server (`jupyter-server`), an IPython kernel (`ipykernel`), and 5 multiplexed TCP/ZeroMQ sockets (`shell`, `iopub`, `stdin`, `control`, `hb`). **Runa replaces that entire stack with a ~380-line Python engine supervised directly by Rust over a single POSIX Unix Domain Socket.**

### 1. End-to-End Execution Lifecycle (Stale Cascade + AST Split + Zero-Copy DuckDB)

When you run cell `[04]` after editing cell `[02]`, Runa detects stale upstream cells by content/mode hash and executes them automatically in order so your RAM never falls silently out of sync:

```mermaid
sequenceDiagram
    actor User
    participant UI as "React UI + CodeMirror 6"
    participant Rust as "Rust WorkerSupervisor (Tauri IPC)"
    participant UDS as "Unix Domain Socket (/tmp/*.sock)"
    participant Py as "Python WorkerEngine (AST + RAM)"
    participant Duck as "DuckDB In-Memory"

    User->>UI: Press Shift+Enter on Cell [04]
    UI->>UI: Compute cell hashes -> detect Cell [02] is Stale
    UI->>Rust: invoke("run_python", Cell [02])
    Rust->>UDS: JSON-RPC 2.0 request (line-delimited)
    UDS->>Py: Dispatch run_python()
    Py->>Py: 1. Rewrite !pip / %magics (1:1 line numbers)
    Py->>Py: 2. ast.parse() -> split body + trailing ast.Expr
    Py->>Py: 3. exec(body) + eval(last_expr) in persistent namespace
    Py->>Py: 4. Capture stdout/stderr, Matplotlib PNGs & numeric stats
    Py-->>UDS: Strict JSON-RPC response (NaN/Inf sanitized)
    UDS-->>Rust: Read response & normalize_cell_result()
    Rust-->>UI: Update Cell [02] fresh + Document View

    UI->>Rust: invoke("run_sql", Cell [04], out_var="top_churn")
    Rust->>UDS: JSON-RPC 2.0 run_sql
    UDS->>Py: Sync DataFrames in RAM -> DuckDB views
    Py->>Duck: Execute SQL (zero-copy over Arrow/Pandas)
    Duck-->>Py: Bind result to namespace["top_churn"]
    Py-->>Rust: Table preview + columns/dtypes/null% + numeric stats
    Rust-->>UI: Render Document View, Inspector & RAM Vars
```

### 2. Why Single-Socket JSON-RPC + POSIX Process Groups Beat ZeroMQ

Instead of guessing whether a hung training loop is dead via heartbeat sockets, Rust places the Python worker in its own **POSIX Process Group (`setpgid(0, 0)`)**:

```mermaid
flowchart TD
    RUST["Rust WorkerSupervisor"] -->|"Spawns with setpgid(0, 0)"| PGID_TREE
    subgraph PGID_TREE["Isolated Worker Process Tree (same PGID)"]
        PY["Python WorkerEngine (UDS JSON-RPC 2.0)"]
        SUB1["scikit-learn / joblib child"]
        SUB2["XGBoost / PyTorch threads"]
        PY --> SUB1
        PY --> SUB2
    end

    RUST -->|"Stop button -> kill(-pgid, SIGINT)"| INT["Python raises KeyboardInterrupt<br/>RAM & DataFrames stay alive"]
    RUST -->|"Force Kill -> kill(-pgid, SIGKILL)"| KILL["Terminates entire frozen C/C++ tree<br/>Respawns clean worker"]
    RUST -->|"Every 1s/3.5s -> ps -o rss,%cpu -g pgid"| METRICS["Aggregated RAM (MB) + CPU (%)<br/>across entire training tree"]
```

- **Zero open TCP ports:** Everything stays on a private local Unix socket (`/tmp/pyworkbench-<uuid>.sock`), unlinked automatically on `SIGTERM`.
- **No `stdout` corruption:** Because IPC never shares `stdout`/`stderr`, `print()` calls, C-extension warnings, and `tqdm` output can never break the protocol.
- **Interrupt without amnesia:** Pressing **Stop (`SIGINT`)** aborts a runaway cell via `KeyboardInterrupt` while keeping your 2 GB DataFrame safely in RAM.

### 3. Bidirectional Jupyter & Colab Compatibility Without Running Jupyter

Even though Runa does not run `ipykernel`, you can open existing `.ipynb` notebooks from JupyterLab or Google Colab, run their `!pip` / `%magics` / `%%sql` cells natively, and export back whenever needed:

```mermaid
flowchart LR
    IPYNB["Jupyter / Colab (.ipynb JSON)"] -->|"format.rs import_ipynb()<br/>Converts %%sql -> native SQL cells"| DOC["In-Memory Cell Model<br/>(PY · SQL · MD)"]
    PYFILE["Git-Friendly Script (.py)<br/>PEP 723 header + # %% markers"] <-->|"parse_document() / serialize_document()"| DOC
    DOC -->|"format.rs export_ipynb()"| IPYNB_OUT["Standard .ipynb v4"]
    DOC -->|"exportHtml.ts"| HTML["Standalone HTML Report<br/>(Tables + PNGs + KaTeX)"]
    DOC -->|"magics.py 1:1 rewriter"| UV["!pip -> uv pip --python active_venv<br/>%cd / %pwd -> worker cwd<br/>%matplotlib inline -> no-op"]
```

---

## How Each Subsystem Works

### 5.1 Python + DuckDB Worker over Unix Domain Socket
Package: [`worker/runa_worker/`](worker/runa_worker/) (thin entrypoint at [`worker/main.py`](worker/main.py))

- **Transport:** Line-delimited JSON-RPC 2.0 server over `AF_UNIX` (`SOCK_STREAM`) in `server.py`. Clean POSIX signal semantics: `SIGINT` interrupts only the active cell (ignored while idle) and `SIGTERM` shuts down cleanly and unlinks the socket file.
- **RPC Methods:**
  - `ping`: worker health, exact Python version (`sys.version`), and PID.
  - `run_python`: preprocesses Jupyter/Colab magics, parses the AST (`ast.parse`), splits the trailing `ast.Expr` to return REPL-style values, captures `stdout`/`stderr`, collects multiple Matplotlib figures (`Agg` backend), and computes `count`/`mean`/`min`/`max`/`std` for tabular outputs.
  - `run_sql`: registers DataFrames in `self.namespace` as zero-copy DuckDB views, executes SQL (bounded by sample limit in `Sample` mode or full in `Full` mode), binds the result to `out_var` as Pandas or Polars, and returns the table preview.
  - `fetch_rows`: in-memory pagination and sorting (`sort_by`, `sort_dir`, `offset`, `limit`) on any DataFrame without re-running the cell.
  - `list_vars`: inspects live variables in `self.namespace` with type, shape, byte footprint, and column names.
  - `complete`: 4-layer contextual completion:
    1. DataFrame column names inside `df["...`, `df[["a", "...`, `df.loc[:, "...`.
    2. Navigable relative/absolute file paths (`../`, `./`, subdirectories with sizes) inside quotes in Python and SQL.
    3. `jedi.Interpreter` enriched with real runtime types/shapes from `self.namespace`.
    4. Direct introspection fallback (`dir(obj)` / `namespace`).
  - `lint` / `format_python`: live notebook-aware diagnostics via **Ruff** (with `ast.parse` fallback)—ignores cell-isolated false positives (`F401`, `W292`, `B018`, `E402`), checks `F821` against both live RAM and symbols declared in preceding cells, supports configurable strict mode (`E,F,W,B,SIM,UP`), and formats cells via `Shift+Alt+F`.
  - `hover`: VS Code-style hover tooltips via Jedi (signatures & docstrings) plus live DataFrame shape/column inspection.
  - `ai_context`: strict ≤8 KB **schema-only** RAM summary (DataFrame shapes/dtypes, DuckDB tables, last traceback; **0 data rows**) for on-demand CLI suggestions.
  - `set_cwd`: updates `os.chdir()`, pins `sys.path[0]` to the active folder, and invalidates `importlib` caches so local `.py` module imports (`from config import ...`) work live.
  - `attach_db` / `detach_db` / `list_connections`: attaches external `SQLite`, `PostgreSQL`, `MySQL`, or `DuckDB` databases (`READ_ONLY` supported).
  - `reset`: clears the namespace, closes Matplotlib figures, recreates the DuckDB connection, and triggers `gc.collect()`.

### 5.2 Rust Process Supervisor (POSIX Process Groups)
File: [`src-tauri/src/worker.rs`](src-tauri/src/worker.rs)

- **Process Group Isolation:** Spawns the worker with `libc::setpgid(0, 0)` in `pre_exec`, so `uv`, Python, and any child workers (`joblib`, `scikit-learn`, `PyTorch`) share one PGID.
- **Graceful Stop vs. Force Kill:**
  - **Stop (`SIGINT`):** `kill(-pgid, SIGINT)` raises `KeyboardInterrupt` in Python without wiping variables in RAM.
  - **Force Kill (`SIGKILL`):** `kill(-pgid, SIGKILL)` terminates the entire stuck native C/C++ process tree and spawns a fresh worker.
- **Process-Tree Resource Telemetry:** `read_group_metrics(pgid)` polls `ps -o rss=,%cpu= -g <pgid>` and aggregates resident memory (MB) and CPU (%) across the **entire training process tree**.
- **Persistent `active_cwd`:** Reapplied across restarts and Python version switches.

### 5.3 File Formats: `.py` (PEP 723), `.ipynb`, and HTML
File: [`src-tauri/src/format.rs`](src-tauri/src/format.rs)

- **Native `.py` (PEP 723):** Dependencies live in a standard `# /// script` (`dependencies = [...]`) block compatible with `uv run`; cells use `# %%`, `# %% [markdown]`, and `# %% [sql] out=sales`.
- **`.ipynb` Interoperability:** Imports Jupyter/Colab notebooks (converting `%%sql` cells into native DuckDB SQL cells) and exports standard v4 `.ipynb` JSON.
- **HTML Export:** Generates a self-contained HTML report with tables, embedded charts, and KaTeX math.

### 5.4 Virtual Environments (`.venv` via `uv`) & Memory Isolation
Files: [`src-tauri/src/worker.rs`](src-tauri/src/worker.rs), [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs)

- **Default `Base` environment:** Instant start for scratch sheets via the bundled worker environment (`app_data_dir/worker/.venv`).
- **Explicit per-project `.venv`:** Detects `.venv/` or `venv/` when opening a folder, activates ready environments automatically, offers 1-click bootstrap if core worker deps are missing, or creates a fresh `.venv` with Python `3.11`–`3.14` via `uv`.
- **1-Click Python Switch:** Runs `uv venv --python <ver> --clear` + `uv sync` and restarts the worker cleanly.
- **Reactive Package Install:** On `ModuleNotFoundError` (excluding local `.py` modules in your workspace), offers **`+ Install <pkg> & re-run`** with built-in PyPI alias mapping (`sklearn → scikit-learn`, `cv2 → opencv-python`, `PIL → pillow`, etc.).

### 5.5 Colab / Jupyter Compatibility (`!pip`, `%magics`)
File: [`worker/runa_worker/magics.py`](worker/runa_worker/magics.py)

Rewrites magics line-for-line before `ast.parse()` (preserving exact **1:1 line numbers** for tracebacks and respecting multiline string literals):
- `!pip install ...` / `%pip install ...` → redirected to `uv pip install --python <sys.executable>` + `importlib.invalidate_caches()`.
- `!cmd` → runs in active working directory and streams output to cell console.
- `%pwd` / `%cd` → executes on the worker process; `%matplotlib inline`, `%load_ext`, `%config` are handled cleanly as no-ops.

### 5.6 CodeMirror 6 Editor, Live Ruff, Jedi Hover & Path Helper
Files: [`src/components/CodeCellEditor.tsx`](src/components/CodeCellEditor.tsx), [`worker/runa_worker/lint.py`](worker/runa_worker/lint.py), [`worker/runa_worker/hover.py`](worker/runa_worker/hover.py)

- **Universal pair auto-closing:** `()`, `[]`, `{}`, `''`, `""`, and `` `` `` in Python, SQL, and Markdown.
- **Notebook-aware live Ruff + strict mode:** Real-time gutter diagnostics without per-cell noise (`F401`/`W292`/`B018`/`E402`), recognizing live RAM vars and symbols from earlier cells (`pythonSymbols.ts`), optional strict mode (`E,F,W,B,SIM,UP`), and `Shift+Alt+F` `ruff format`.
- **VS Code-style Hover:** Signatures, docstrings (Jedi), and live DataFrame shapes/columns.
- **3-Layer Path Helper:** Navigable relative path completion inside quotes, `📎` cell path picker, and native OS Drag & Drop into cells.

### 5.7 On-Demand Suggestions via Your Local AI CLI
Files: [`src-tauri/src/ai_cli/`](src-tauri/src/ai_cli/), [`src/lib/ghostText.ts`](src/lib/ghostText.ts), [`worker/runa_worker/ai_context.py`](worker/runa_worker/ai_context.py)

Built with Unix restraint—no embedded models, no API keys in Runa, no chat sidebars:
- **Strictly on-demand:** Zero background requests while typing. Triggered only via **`Alt + \`** (silent cursor completion) or **`Cmd + K` / `✦`** (single-line ephemeral prompt anchored to the current line; one-shot, no conversation state).
- **CodeMirror 6 text shadowing:** Inline or multiline ghost text with atomic `Tab` accept (single `Cmd+Z` undo), `Cmd+→` word-by-word accept, type-through prefix advancing, and instant `Esc` (or cursor move) cancellation killing the CLI process group (`kill -pgid`). Deterministic Jedi/DuckDB popups always take priority.
- **CLI-agnostic:** Auto-detects `claude`, `codex`, `opencode`, `agy`, `gemini`, and `ollama` via cached login-shell `PATH`, plus a **Custom** (`stdin → stdout`) command option and a **Test CLI** button in Settings.
- **Sandboxed & privacy-first:** Runs every invocation in an empty ephemeral `/tmp/runa-ai-*` (`0700`) directory with tools disabled and session persistence off, passing only RAM schemas/dtypes and prior cell code (**0 data rows**).

### 5.8 Real Integrated Terminal (Native PTY)
Files: [`src-tauri/src/pty.rs`](src-tauri/src/pty.rs), [`src/components/TerminalPanel.tsx`](src/components/TerminalPanel.tsx)

- Backed by Rust `portable-pty` running your login shell (`$SHELL -l`) with `.venv/bin` automatically prepended to `PATH` and `VIRTUAL_ENV` exported.
- Optional 1-click button in the terminal header (configurable in Settings) to launch your preferred AI CLI directly in the project folder whenever you want a full agent session.
- Rendered with `@xterm/xterm` + `@xterm/addon-fit`, truecolor-synced to your active Runa theme, lazy-spawned and persistent when hidden with `` Ctrl+` ``.

---

## Interface & Workflow

- **Native OS Menu (EN / ES synced):** `File` (`New`, `Open Folder`, `Open File`, `Save`, `Save As`, `Export .ipynb`, `Export HTML`), `Edit`, and `View`.
- **Minimal TopBar & Compact TabBar (`30px`):** Open multiple `.py`/`.ipynb` documents from the same project sharing one worker (`0 ms` switch), dirty `•` indicator, middle-click / `Cmd+W` close, and 3-icon view switcher (`Code Only | Code + Result | Result Only`).
- **Left Icon Rail & Resizable Drawer:**
  - **Outline:** Compact `24px` rows with `#/##/###` hierarchy, `Headings` toggle, exception-only status dots, and smooth scroll.
  - **Files:** VS Code-style grouped tree (*Datasets*, *Documents*, *Exports*) with natural numeric sorting, hot refresh, quick actions (`New`, `Open`, `+ CSV`, `Folder`, `+` create file on disk, `↻`), and inline **rename (`✎`)** and **delete confirmation (`🗑`)** safely confined to the workspace.
  - **Variables in RAM**, **DB Connections (`ATTACH`)**, **Integrated Terminal (`>_`)**, **Packages (`uv · PyPI` with ~60 curated autocomplete suggestions)**, and **Settings** (**English / Español**, 10 classic themes, font/size, strict Ruff toggle, sample limit, SQL output format, and local CLI setup).
- **Right Dual Pane:** **Document View** (live Markdown/LaTeX, scrollable tables with `10 / 20 / 30` row selector, Matplotlib charts with zoom Lightbox, sandboxed dark-aware `_repr_html_`) + focused **Inspector** (pin, sort, paginate, schema/nulls).
- **Bottom StatusBar (`26px`):** `Run Stale / Synced / Stop (SIGINT) | Sample / Full` on the left; live `RAM · CPU` monitor popover (`Free RAM`, `SIGKILL`) `| Python 3.x · .venv | Restart` on the right.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Cmd + Enter` | Run current cell |
| `Shift + Enter` | Run current cell & advance |
| `Cmd + N` / `Cmd + W` | New tab / Close active tab |
| `Cmd + O` / `Cmd + Shift + O` | Open file (`.py` / `.ipynb`) / Open project folder |
| `Cmd + S` / `Cmd + Shift + S` | Save / Save As |
| `Cmd + B` | Toggle sidebar |
| `` Ctrl + ` `` | Toggle integrated terminal |
| `Ctrl + Space` | Trigger deterministic autocomplete (Jedi / DuckDB) |
| `Alt + \` | Request on-demand ghost-text completion at cursor (local CLI) |
| `Cmd + K` | Open single-line ephemeral AI prompt on current line |
| `Tab` / `Cmd + →` / `Esc` | Accept full suggestion / accept next word / cancel |
| `Shift + Alt + F` | Format Python cell with `ruff format` |
| `Cmd + /` | Toggle line/block comment |
| `Cmd + D` | Select next occurrence (multi-cursor) |
| `Cmd + F` | Find & replace inside cell |
| `Alt + ↑` / `Alt + ↓` | Move line up / down |
| `Shift + Alt + ↓` | Duplicate line |

---

## Technical Comparison

| Capability | **Runa** | JupyterLab | VS Code + Jupyter | RunJS |
| :--- | :---: | :---: | :---: | :---: |
| Installer size | **~7.0 MiB** | Browser + Python server | ~350–450 MiB (Electron) | ~120 MiB (Electron) |
| Cold start | **< 1s** | 3–8s | 2–5s | ~1.5s |
| Git-friendly native format | **Yes (`.py` PEP 723)** | No (`.ipynb` JSON) | `.ipynb` / `# %%` | `.js` / `.ts` |
| `.ipynb` import / export | **Yes** | Yes | Yes | No |
| Zero-copy DuckDB SQL | **Yes** | Via extension/code | Via extension/code | No |
| Live Document View side-by-side | **Yes** | No | No | Yes (JS only) |
| 1-click `.venv` & Python switching | **Yes (`uv`)** | Manual | Partial | N/A |
| Process-tree CPU/RAM monitor | **Yes (`PGID`)** | Extension | No | No |
| Integrated PTY terminal w/ `.venv` | **Yes** | Yes (web) | Yes | No |

---

## Local Development, Tests & Building

### Prerequisites (macOS / Linux)
- **Rust** (`rustup`, `rustc >= 1.80`, `cargo`) + Xcode Command Line Tools (macOS) or `webkit2gtk` dev libs (Linux)
- **Node.js** (`>= 20`) and **pnpm** (`>= 9`)
- **uv** (`curl -LsSf https://astral.sh/uv/install.sh | sh`)

### 1. Install dependencies
```bash
pnpm install
uv sync --project worker
```

### 2. Run in development mode (hot reload)
```bash
pnpm tauri dev
```

### 3. Full validation suite (`233 tests`)
```bash
# Single command: runs Vitest (84) + tsc/vite build + Cargo test (54) + Pytest (95)
pnpm check

# Or individually:
pnpm test                                                          # 84 Vitest tests (src/lib/)
pnpm build                                                         # tsc + vite build
pnpm test:rust                                                     # 54 Cargo tests (src-tauri/)
pnpm test:worker                                                   # 95 Pytest tests (worker/ + UDS E2E)
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

### 4. Build native release bundles
```bash
pnpm tauri build
```

---

## Documentation for Contributors & AI Agents

If you want to review the codebase, add a feature, or pair with an AI coding agent (Claude Code, Codex, OpenCode, Gemini CLI, Antigravity, Cursor, Zed), start here:

- **[`AGENTS.md`](AGENTS.md)** — Quickstart map, non-negotiable architectural invariants, verification gates, and safe feature-extension recipes for AI agents and engineers.
- **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** — Deep dive into the 3-layer architecture, POSIX process-group supervisor, notebook execution lifecycle, and module boundaries.
- **[`docs/IPC_CONTRACTS.md`](docs/IPC_CONTRACTS.md)** — Complete specification of all Tauri commands, Tauri events, and UDS JSON-RPC 2.0 worker methods.
- **[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)** — Local environment setup, testing standards, cross-platform Rust hygiene, visual diagrams (`docs/diagrams/`), and release workflow.

---

## Roadmap

See the full milestone breakdown in **[`ROADMAP.md`](ROADMAP.md)**.

- [x] **macOS code signing & notarization:** Apple Developer ID signed & notarized builds (`aarch64` + `x64`).
- [x] **Native Windows support:** `x64` NSIS + MSI installers and loopback TCP worker transport.
- [x] **`v0.1.3` — Frictionless `0.1` polish:** IPython-compatible `display()`, external file-edit reload banner, and guided 1-click `uv` bootstrap.
- [x] **`v0.2.0` — Engine v2 (Streaming + DAP Debugger + Decoupling):** async worker notifications, live `stdout`/`stderr` streaming, integrated DAP debugger (clickable breakpoints, stepping, Run & Debug sidebar, live DataFrame locals & watch eval), and standalone `runa-worker` engine with pluggable adapter boundaries.
- [ ] **`v0.3.0` — Decoupled Frontend Engine, Native Instrument UI, Export Wizard & Git:** separate document models from view renderers (continuous script/text editor vs. notebook cells on the same file), dedicated `Cmd+,` Settings modal, OS monospace/Nerd Font & ligatures engine, interactive Export Wizard (cell selection + live preview to HTML/PDF/Markdown/filtered `.ipynb`), lightweight Git status/diff/history, and global workspace search.
- [ ] **`v0.4.0` — Security & Distribution:** OS Keychain DB credentials, Tauri auto-updater, Homebrew Cask / Winget, optional interactive charts, and `runapy.app`.

---

<div align="center">
  <sub>Built with respect for hardware, low-level engineering, and the time of people who work with data.</sub>
</div>
