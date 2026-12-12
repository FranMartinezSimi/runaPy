# Contributing to Runa

Thanks for your interest in contributing to **Runa**! Whether you are a human engineer or pairing with an AI coding agent, this guide explains how to set up your environment, follow the repository's low-level invariants, run the full validation suite, and ship clean pull requests.

> **Using an AI coding agent?** Point it to [`AGENTS.md`](../AGENTS.md) first—it summarizes the architecture boundaries, critical invariants, and exact verification commands.

---

## 1. Prerequisites

### macOS (Apple Silicon / Intel)
- **Rust** (`rustup`, `rustc >= 1.80`, `cargo`) + Xcode Command Line Tools (`xcode-select --install`)
- **Node.js** (`>= 20`) and **pnpm** (`>= 9`)
- **uv** (`curl -LsSf https://astral.sh/uv/install.sh | sh`)

### Linux (Ubuntu / Debian)
In addition to Rust, Node.js 20+, pnpm 9+, and `uv`, install Tauri v2's native WebKitGTK & packaging dependencies:

```bash
sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf \
  libfuse2 \
  squashfs-tools
```

---

## 2. Local Setup & Development

```bash
# 1. Install frontend dependencies
pnpm install

# 2. Provision the base Python worker environment (includes pytest, ruff, jedi, duckdb)
uv sync --project worker

# 3. Launch Runa in hot-reload development mode
pnpm tauri dev
```

---

## 3. Verification Gates (Required Before Opening a PR)

Every PR must pass **all three runtimes** plus strict Clippy linting with zero warnings:

```bash
# Runs: Vitest (84) -> tsc + vite build -> Cargo test (52) -> Pytest (90)
pnpm check

# Strict Rust linting (CI runs this on macOS, Ubuntu 22.04, and Windows)
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

For faster iteration while working on a single layer:

| Layer | Command | What it covers |
| :--- | :--- | :--- |
| TypeScript unit tests | `pnpm test` | Pure helpers in `src/lib/__tests__/` (including i18n EN/ES key & placeholder parity) |
| TypeScript type-check | `pnpm exec tsc --noEmit` | Strict TS contract checks across components, hooks, and IPC types |
| Rust unit tests | `pnpm test:rust` | `format.rs`, `normalize.rs`, `env.rs`, `worker.rs`, `ai_cli/` |
| Python worker + UDS E2E | `pnpm test:worker` | `engine.py`, `magics.py`, `serializer.py`, `sql_engine.py`, `lint.py`, `hover.py`, `ai_context.py`, `server.py` |

---

## 4. Engineering Conventions by Layer

### 4.1 Frontend (`src/`)
- **Keep `src/App.tsx` thin:** Extract stateful orchestration into domain hooks under `src/hooks/` and pure deterministic logic into `src/lib/` with Vitest unit tests.
- **Strict i18n parity (English default + Spanish):** Every visible label, tooltip, aria-label, and error string must be added to **both** `src/lib/locales/en.ts` and `src/lib/locales/es.ts` using identical keys and `{placeholder}` names. `src/lib/__tests__/i18n.test.ts` enforces this automatically.
- **CSS 9-layer cascade:** Place styles in the appropriate file under `src/styles/` (`tokens.css`, `layout.css`, `primitives.css`, `drawers.css`, `cells.css`, `preview-inspector.css`, `terminal.css`, `editor-cm.css`, `themes.css`). Do not change their import order in `src/styles.css`.
- **React 19 `StrictMode` hygiene:** Any async Tauri `listen(...)` inside `useEffect` must guard against unmount before resolution using a `let cancelled = false;` flag.
- **No heavy UI frameworks:** Keep the bundle lean—prefer native DOM/CSS variables and focused CodeMirror 6 extensions.

### 4.2 Rust Backend (`src-tauri/src/`)
- **Modular Tauri commands:** Add new `#[tauri::command]` handlers to `src-tauri/src/commands/{worker,files,ai,pty}.rs` and register them in `src-tauri/src/lib.rs` (keep `lib.rs` as a thin bootstrap).
- **Cross-platform `#[cfg]` discipline:** CI compiles with `-D warnings` on Linux (`ubuntu-22.04`) and macOS. Guard macOS-only fields, imports, or helpers with `#[cfg(target_os = "macos")]` so Linux builds never fail with `dead_code` or `unused_imports`.
- **Process groups & pipes:** Spawn worker and CLI child processes with `setpgid(0, 0)` and terminate the full group (`kill(-pgid, SIGKILL)`) on cancel/timeout/`Drop`. Never attach `Stdio::piped()` to long-lived worker `stdout`/`stderr` without an active reader.
- **Workspace path safety:** All workspace file CRUD in `env.rs` must canonicalize paths, reject path separators/`..` in filenames, and verify `starts_with(workspace_dir)`.
- **Update IPC docs:** Whenever you add, rename, or change a Tauri command or event, update [`docs/IPC_CONTRACTS.md`](./IPC_CONTRACTS.md) in the same PR.

### 4.3 Python Worker (`worker/runa_worker/`)
- **Strict JSON compliance:** `server.py` serializes responses with `json.dumps(..., allow_nan=False)`. Any non-JSON value (`NaN`, `Inf`, `numpy` scalars, `Timestamp`, binary blobs) must be sanitized in `serializer.py`.
- **1:1 line-number preservation:** `magics.py` must always return the exact same number of lines as its input so Python tracebacks and Ruff diagnostics line up with editor line numbers.
- **Zero-row privacy in `ai_context.py`:** Never include DataFrame cell values, sample rows, or variable string payloads in `ai_context`—schemas, shapes, dtypes, table names, and tracebacks only (strict ≤8 KB cap).

---

## 5. Architecture Diagrams, Graphify & Visual Docs

We actively welcome **dependency graphs, Graphify exports, and internal flow diagrams** that help contributors and AI agents navigate Runa's internals faster!

- Place generated visual assets, Graphify graphs, or standalone diagram files under **`docs/diagrams/`** (e.g., `docs/diagrams/worker-lifecycle.mmd`, `docs/diagrams/graphify-overview.svg`, or `docs/diagrams/README.md`).
- Prefer **Mermaid** (`.md` fenced blocks) or lightweight **SVG** over large raster screenshots so diagrams stay git-diffable and crisp in both light and dark GitHub themes.
- Link new diagrams from the relevant section of [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) so humans and agents discover them immediately.

---

## 6. Pull Request Policy & Anti-Slop Rules

Runa is maintained by a small team that values careful, minimal, low-level engineering over volume.

1. **Open an issue first for non-trivial changes:** Before implementing a new feature, UI redesign, or large refactor, open an issue to align on scope and architecture. Unsolicited large PRs may be closed without review.
2. **AI-assisted code is welcome; unreviewed AI slop is not:**
   - You are personally accountable for **every line** in your diff. Do not submit code you have not read, understood, and tested yourself.
   - Disclose material AI assistance in the PR description.
   - PRs containing drive-by refactors, speculative abstractions, hallucinated APIs, weakened tests, or unverified LLM-generated patches will be **closed without review**.
3. **Branch from `master`:** Use concise descriptive branch names (`feat/settings-modal`, `fix/ruff-f821-walrus`, `docs/graphify-flows`).
4. **Conventional-style commits:** `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`, `ci:`.
5. **Keep PRs focused:** One logical change per PR, accompanied by unit/regression tests for any bugfix or new edge case.
6. **Checklist before requesting review:**
   - [ ] Linked issue exists and was discussed (for non-trivial features or refactors).
   - [ ] `pnpm check` passes locally (Vitest + tsc/Vite + Cargo + Pytest).
   - [ ] `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` passes with 0 warnings.
   - [ ] `en.ts` and `es.ts` updated for any UI copy changes.
   - [ ] `docs/IPC_CONTRACTS.md` / `docs/ARCHITECTURE.md` updated if commands, events, or subsystem boundaries changed.

---

## 7. Release Workflow (Maintainers)

Runa keeps `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml` synchronized via `scripts/release.mjs`:

```bash
# Preview the version bump without modifying files
pnpm release 0.1.2 --dry-run

# Run full checks, bump versions, commit, and create annotated tag v0.1.2
pnpm release 0.1.2

# Push branch and tag to trigger .github/workflows/release.yml (macOS + Linux artifacts)
git push origin master && git push origin v0.1.2
```

For local macOS `.dmg` smoke tests, build the `.app` bundle and package the `.dmg` directly (and remove `src-tauri/target/` afterward if reclaiming disk space):

```bash
pnpm tauri build --bundles app
```

---

## License

Runa is licensed under **GPL-3.0-only** ([`LICENSE`](../LICENSE)). By submitting a contribution, you agree that your work will be licensed under the same license.
