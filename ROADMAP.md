# Runa Roadmap

Runa follows a **systems-first** roadmap: stabilize the core runtime and IPC contracts before layering heavier UI features on top. Priorities may shift based on real user feedback and bug reports.

---

## Shipped (`v0.1.0` – `v0.1.2`)

- [x] **Custom Jupyter-less notebook engine:** isolated Python worker supervised by Rust over Unix Domain Socket (macOS/Linux) and loopback TCP `127.0.0.1` (Windows).
- [x] **Plain `.py` (PEP 723) + bidirectional `.ipynb`:** git-friendly source files, `# %%` cell support, and plain `.py` module editing.
- [x] **Zero-copy DuckDB SQL cells:** query in-memory Pandas/Polars/Arrow DataFrames and local CSV/Parquet/XLSX files alongside Python.
- [x] **Live Document View & Inspector:** side-by-side rendered report (Markdown, KaTeX LaTeX, tables, Matplotlib PNGs) with paginated table inspection.
- [x] **Environment & package management:** 1-click `.venv` creation and package installs powered by `uv`, recursive workspace file tree, and process-tree CPU/RAM telemetry.
- [x] **Integrated PTY terminal & BYO-CLI assistance:** interactive shell with active `.venv` + optional on-demand local CLI delegation (no invasive cloud copilot).
- [x] **Cross-platform native releases:** macOS Apple Developer ID signed & notarized (`aarch64` / `x64`), Windows (`x64` NSIS + MSI), and Linux (`.tar.gz`, `.deb`, `.AppImage`), verified by 226 automated tests across 3 OSes.

---

## `v0.1.3` — Frictionless `0.1` Polish

Close the `0.1` series by removing day-one friction reported by early users:

- [ ] **IPython-compatible `display()` built-in:** inject `display()` into `WorkerEngine.namespace` so imported Jupyter/Colab notebooks render rich outputs without `NameError`.
- [ ] **External file-change banner:** detect when an external editor or terminal CLI modifies the currently open `.py` file on disk and offer a non-destructive reload/diff prompt.
- [ ] **Zero-prerequisite `uv` onboarding:** bundle `uv` as an optional sidecar (`externalBin`) or guided 1-click bootstrap for non-technical users on fresh machines.
- [ ] **Real-world stabilization:** bugfixes from early macOS, Windows, and Linux adopters.

---

## `v0.2.0` — Engine v2: Streaming, Debugger (DAP) & Decoupling

Evolve the worker transport from blocking request/response into a clean asynchronous engine so streaming output, interactive debugging, and standalone reuse share one solid foundation:

- [ ] **Asynchronous worker protocol (JSON-RPC 2.0 + push notifications):** decouple the socket/control loop from the cell execution thread.
- [ ] **Live `stdout` / `stderr` streaming:** stream `print()` logs, training epochs, and progress output in real time while a cell is running.
- [ ] **Integrated Debugger built on DAP (Debug Adapter Protocol):**
  - Clickable breakpoints in the CodeMirror 6 gutter per cell and across workspace `.py` files (leveraging 1:1 line-number preservation).
  - Standard execution controls: `Continue`, `Step Over`, `Step Into`, `Step Out`, `Stop`.
  - **Call Stack + Local Variables** inspection (including live DataFrame inspection while paused) and frame-scoped expression evaluation (*Watch / Debug Console*).
  - Backend adapter evaluation during the `v0.2.0` design spike: `debugpy` (battle-tested DAP backend) vs. lightweight stdlib `bdb` / `sys.monitoring` behind the same DAP boundary.
- [ ] **Standalone decoupled engine (`runa-engine`):** extract `worker/runa_worker` with a versioned protocol specification and an **adapter layer** so external tools can reuse or extend runtimes and renderers independently of the desktop UI.

---

## `v0.3.0` — Native Instrument UI, Typography, Settings & Git

Elevate the workbench into a calm, high-density engineering instrument:

- [ ] **Dedicated Settings window/modal (`Cmd+,` / `Ctrl+,`):** replace the narrow sidebar settings drawer with a spacious, searchable configuration dialog.
- [ ] **Typography engine:** OS monospace & Nerd Font discovery, bundled fallback monospace font, independent Editor vs. Terminal font settings, and a real font-ligatures toggle.
- [ ] **Visual redesign ("native instrument"):** sharper visual hierarchy, refined spacing, and restrained chrome tailored for long coding/analysis sessions.
- [ ] **Interactive Export Wizard (preview & cell curation):** select which cells to include, choose per-cell visibility (*code + output*, *output only*, or *omit*) with reproducible `# %%` export flags, live report preview, and export to standalone HTML, print-clean PDF, Markdown + images, or filtered `.ipynb` without Pandoc/LaTeX bloat.
- [ ] **Lightweight Git integration:** workspace git status indicators, cell/file diff view for plain `.py` notebooks, and commit history viewer.
- [ ] **Workspace navigation & search:** global search/replace (`Cmd+Shift+F`) and document cell outline for large notebooks.

---

## `v0.4.0` — Security, Distribution & Ecosystem

- [ ] **OS Keychain database credentials:** store PostgreSQL/MySQL secrets in macOS Keychain, Windows Credential Manager, or Linux Secret Service.
- [ ] **Native auto-updater & package managers:** Tauri Updater (`latest.json` via GitHub Releases), Homebrew Cask (`brew install --cask runa`), and Winget manifest.
- [ ] **Optional interactive charts:** lightweight sandboxed HTML rendering (Plotly / Altair) alongside static Matplotlib PNGs.
- [ ] **Project home & sustainability:** `runapy.app` landing/docs site and optional GitHub Sponsors / `FUNDING.yml` support.

---

## Want to Influence the Roadmap?

Open a [Feature Request](https://github.com/FranMartinezSimi/runaPy/issues/new?template=feature_request.yml) or start a thread in [GitHub Discussions](https://github.com/FranMartinezSimi/runaPy/discussions). Please read [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) before opening non-trivial pull requests.
