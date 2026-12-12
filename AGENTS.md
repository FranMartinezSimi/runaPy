# AGENTS.md — Contributor & AI Coding Agent Guide for Runa

> This file gives AI coding agents (Claude Code, Codex, OpenCode, Gemini CLI, Antigravity, Cursor, Zed) and human engineers the exact mental model, invariants, commands, and safety boundaries required to work on **Runa** cleanly without breaking IPC contracts or cross-platform builds.

---

## 1. Project Identity & Non-Negotiable Principles

**Runa** is a lightweight (~7 MiB installer), local-first desktop workbench for **Python**, **SQL (DuckDB)**, and **Markdown + LaTeX**, built with **Tauri v2 (Rust)** + **React 19 / TypeScript (CodeMirror 6, xterm.js)** + an **isolated Python worker (`uv` + DuckDB)** communicating over a **Unix Domain Socket (JSON-RPC 2.0)**.

Before making architectural or UX changes, respect these core constraints:
1. **Stay lightweight & native:** Never add Electron, Jupyter (`ipykernel`/`pyzmq`), heavy runtime frameworks, or unnecessary npm/Cargo dependencies.
2. **No embedded AI chatbots or API keys:** Full agentic work happens in the user's own CLI inside the integrated PTY terminal (`>_`). In-editor AI stays strictly on-demand (`Alt+\` / `Cmd+K` / `✦`) via sandboxed local CLIs (`stdin -> stdout`) with **0 data rows** sent by default.
3. **Preserve strict layer boundaries:**
   - **Frontend (`src/`):** Pure UI, CodeMirror 6 extensions, React domain hooks, and pure logic helpers in `src/lib/`. Never execute Python/shell directly; always call typed Tauri commands via `invoke(...)`.
   - **Rust (`src-tauri/src/`):** Process supervision (`PGID`), UDS JSON-RPC transport, file I/O (`.py` PEP 723 / `.ipynb` / guarded workspace CRUD), native OS menus, PTY management, and sandboxed AI CLI runner.
   - **Python Worker (`worker/runa_worker/`):** Persistent RAM `namespace`, AST execution, DuckDB zero-copy SQL, Jedi completion/hover, Ruff live linting/formatting, and schema-only `ai_context`.
4. **English default + Spanish parity:** Every user-facing string in the UI MUST live in both `src/lib/locales/en.ts` and `src/lib/locales/es.ts` with identical keys and `{placeholders}` (enforced by `src/lib/__tests__/i18n.test.ts`). Native OS menu strings live in `src-tauri/src/menu.rs`.

---

## 2. Repository Map

| Path | Ownership & Responsibility |
| :--- | :--- |
| `src/App.tsx` | Thin top-level layout & state orchestrator (~590 lines). Keep domain logic in `src/hooks/` and pure helpers in `src/lib/`. |
| `src/types.ts` | Shared TypeScript contracts mirroring Rust (`format.rs`, `normalize.rs`, `worker.rs`, `ai_cli/`) and Python worker payloads. |
| `src/hooks/` | `useTabs`, `useAiCli`, `useWorkspaceFiles`, `useCellExecution`, `useAppShortcuts`, `useWorkerLifecycle`, `useDocumentIO`, `useResizablePanes`. |
| `src/lib/` | Pure unit-tested helpers (`i18n.ts`, `locales/{en,es}.ts`, `cm/{theme,sources}.ts`, `ghostText.ts`, `aiEvents.ts`, `pythonSymbols.ts`, `cells.ts`, `files.ts`, `outline.ts`, `paths.ts`, `pypi.ts`, `pypiCatalog.ts`, `settings.ts`, `tabs.ts`, `exportHtml.ts`). |
| `src/components/` | Focused UI components (`TopBar`, `TabBar`, `StatusBar`, `IconRail`, `CellsColumn`, `CodeCellEditor`, `DocumentPreviewPane`, `InspectorPane`, `TerminalPanel`, `drawers/*`). |
| `src/styles/` | 9-layer CSS cascade imported in strict order by `src/styles.css` (`tokens` -> `layout` -> `primitives` -> `drawers` -> `cells` -> `preview-inspector` -> `terminal` -> `editor-cm` -> `themes`). |
| `src-tauri/src/lib.rs` | Minimal bootstrap (~94 lines): `AppState` and `tauri::generate_handler![...]`. |
| `src-tauri/src/commands/` | Modular Tauri IPC handlers (`worker.rs`, `files.rs`, `ai.rs`, `pty.rs`). |
| `src-tauri/src/worker.rs` | `WorkerSupervisor`: POSIX `setpgid(0, 0)`, UDS JSON-RPC client, `uv` `.venv` lifecycle, `ps -g` metrics, `SIGINT`/`SIGKILL`. |
| `src-tauri/src/ai_cli/` | Sandboxed local CLI runner (`mod.rs`, `adapters.rs`, `prompt.rs`) using `/tmp/runa-ai-*` (`0700`) and `kill(-pgid, SIGKILL)`. |
| `src-tauri/src/format.rs` | Lossless parser/serializer for PEP 723 `# %%` `.py` files and `.ipynb` v4 import/export. |
| `src-tauri/src/normalize.rs` | Normalizes nested worker JSON-RPC payloads into the flat `ExecutionResult` / `WorkspaceVar` contract expected by React. |
| `src-tauri/src/env.rs` | `uv`/`.venv`/bundle resource resolution, natural Unicode sorting, and path-traversal-guarded workspace file CRUD. |
| `src-tauri/src/menu.rs` | Native macOS/Linux menu with dynamic EN/ES switching (`#[cfg(target_os = "macos")]` strictly applied to macOS-only fields). |
| `src-tauri/src/pty.rs` | Native `portable-pty` terminal (`$SHELL -l` + automatic `.venv/bin` `PATH` injection). |
| `worker/runa_worker/` | `engine.py`, `server.py`, `magics.py`, `serializer.py`, `sql_engine.py`, `completion.py`, `lint.py`, `hover.py`, `ai_context.py`. |
| `docs/` | Deep-dive technical docs (`ARCHITECTURE.md`, `IPC_CONTRACTS.md`, `CONTRIBUTING.md`) and flow diagrams. |

---

## 3. Essential Commands

Always run verification before committing or opening a PR:

```bash
# 1. Full cross-runtime validation (83 Vitest + tsc/Vite build + 49 Cargo + 90 Pytest = 222 tests)
pnpm check

# 2. Strict Rust lint (must pass with 0 warnings on BOTH macOS and Linux)
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# 3. Individual suites during fast iteration
pnpm test                                                          # Vitest unit tests (src/lib/__tests__/)
pnpm exec tsc --noEmit                                             # TypeScript type-check
pnpm test:rust                                                     # Rust unit tests
pnpm test:worker                                                   # Python worker + UDS E2E tests (pytest)

# 4. Local development (hot reload)
pnpm tauri dev

# 5. Cut a synchronized version bump & tag (updates package.json, tauri.conf.json, Cargo.toml)
pnpm release <version> --dry-run
pnpm release <version>
```

---

## 4. Critical Low-Level Invariants (Do Not Break)

1. **Strict JSON serialization in Python (`allow_nan=False`):**
   - `worker/runa_worker/server.py` enforces `json.dumps(..., allow_nan=False)`. Any `NaN`, `Infinity`, `numpy` scalar, `Timestamp`, or non-JSON value MUST be sanitized in `serializer.py` before returning.
2. **Never use `Stdio::piped()` for long-lived worker stdout/stderr:**
   - `worker.rs` uses `Stdio::null()` so a noisy C extension cannot fill the 64 KB OS pipe buffer and deadlock the worker. All Python cell `stdout`/`stderr` is captured in-process via `contextlib.redirect_stdout/stderr`.
3. **1:1 Line-Number Preservation in `magics.py`:**
   - `preprocess_jupyter_magics()` MUST output the exact same number of lines as the input so Python tracebacks and Ruff lint diagnostics always point to the exact editor line.
4. **POSIX Process Group Lifecycle (`setpgid(0, 0)`):**
   - Both `WorkerSupervisor` (`worker.rs`) and `AiCliManager` (`ai_cli/mod.rs`) spawn children in their own process group and kill `-pgid` on cancel/timeout/`Drop`. Never leave orphaned child processes or lingering `/tmp/pyworkbench-*.sock` / `/tmp/runa-ai-*` files.
5. **Cross-Platform `#[cfg]` Hygiene (CI enforces `-D warnings` on Ubuntu 22.04 & macOS):**
   - Any macOS-only struct field, import, or helper MUST be guarded with `#[cfg(target_os = "macos")]` so Linux `cargo clippy --all-targets -- -D warnings` never fails with `dead_code`.
6. **Workspace Security Guards:**
   - File CRUD (`env.rs`: `create_workspace_file`, `rename_workspace_file`, `delete_workspace_file`) MUST canonicalize paths and verify `starts_with(workspace_dir)` + single-filename validation (`/` / `\` / `..` forbidden).
   - AI CLI runs (`ai_cli/`) MUST execute inside an empty `/tmp/runa-ai-<uuid>` (`0700`) directory with tools disabled and schema-only `ai_context` (0 row values).
7. **Tauri v2 Version Alignment:**
   - Keep `@tauri-apps/api` minor version aligned with Rust `tauri` in `src-tauri/Cargo.lock` (currently `2.12.x`), or `tauri build` will reject the mismatch.
8. **React 19 `StrictMode` Event Listener Safety:**
   - Every async `listen(...)` in a `useEffect` MUST guard against unmount before resolution using a `let cancelled = false;` flag so duplicate Tauri listeners never leak.

---

## 5. Adding New Features Safely

- **Adding a new Tauri command:**
  1. Place the handler in `src-tauri/src/commands/{worker,files,ai,pty}.rs` (not directly in `lib.rs`).
  2. Register it in `tauri::generate_handler![...]` inside `src-tauri/src/lib.rs`.
  3. Document the command and payload shape in [`docs/IPC_CONTRACTS.md`](./docs/IPC_CONTRACTS.md).
- **Adding a new Worker RPC method:**
  1. Implement the pure logic in a focused module under `worker/runa_worker/`.
  2. Wire it in `WorkerEngine.dispatch()` (`worker/runa_worker/engine.py`).
  3. Add unit & UDS tests in `worker/tests/`.
- **Adding UI text or settings:**
  1. Add the key to BOTH `src/lib/locales/en.ts` and `src/lib/locales/es.ts`.
  2. Run `pnpm test` (`i18n.test.ts` verifies 1:1 key & placeholder parity).
- **Adding a new AI CLI adapter:**
  1. Add the spec and read-only args in `src-tauri/src/ai_cli/adapters.rs` + unit test in `build_provider_args_configures_all_supported_providers`.
  2. Add the provider ID to `AiCliProvider` in `src/types.ts` and the `<select>` in `src/components/drawers/SettingsDrawer.tsx`.

---

## 6. Further Reading

- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — System design, data flows, execution engine, and module boundaries.
- [`docs/IPC_CONTRACTS.md`](./docs/IPC_CONTRACTS.md) — Complete Tauri IPC command catalog, Tauri events, and UDS JSON-RPC 2.0 protocol specification.
- [`docs/CONTRIBUTING.md`](./docs/CONTRIBUTING.md) — Local setup, testing discipline, commit style, and release workflow.
