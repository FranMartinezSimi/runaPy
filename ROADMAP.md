# Runa Roadmap

Runa follows a **systems-first** roadmap: stabilize the core runtime and IPC contracts before layering heavier UI features on top. Priorities may shift based on real user feedback and bug reports.

---

## Shipped (`v0.1.0` – `v0.2.0`)

- [x] **Custom Jupyter-less notebook engine (Protocol v2.0):** isolated Python worker supervised by Rust over Unix Domain Socket (macOS/Linux) and loopback TCP `127.0.0.1` (Windows), with main-thread cell execution, background control plane, live `stdout`/`stderr` streaming, and pluggable `OutputAdapter` / `DebugAdapter` boundaries (`worker/README.md`).
- [x] **Integrated DAP-aligned Python debugger:** zero-dependency `bdb.Bdb` backend, clickable CodeMirror 6 breakpoint gutter, explicit **Debug** vs. **Play** cell buttons, dedicated **Run & Debug** sidebar (`Locals`, `Watch / Evaluate`, `Call Stack`, `Breakpoints`), and slim single-row stepping bar.
- [x] **Plain `.py` (PEP 723) + bidirectional `.ipynb`:** git-friendly source files, `# %%` cell support, plain `.py` module editing, and IPython-compatible `display()` built-in.
- [x] **Zero-copy DuckDB SQL cells:** query in-memory Pandas/Polars/Arrow DataFrames and local CSV/Parquet/XLSX files alongside Python.
- [x] **Live Document View & Inspector:** side-by-side rendered report (Markdown, KaTeX LaTeX, tables, Matplotlib PNGs) with paginated table inspection.
- [x] **Environment & package management:** guided 1-click `uv` bootstrap on fresh machines, 1-click `.venv` creation and package installs, recursive workspace file tree, non-destructive external file-change reload banner, and process-tree CPU/RAM telemetry.
- [x] **Integrated PTY terminal & BYO-CLI assistance:** interactive shell with active `.venv` + optional on-demand local CLI delegation (no invasive cloud copilot).
- [x] **Cross-platform native releases:** macOS Apple Developer ID signed & notarized (`aarch64` / `x64`), Windows (`x64` NSIS + MSI), and Linux (`.tar.gz`, `.deb`, `.AppImage`), verified by 233 automated tests across 3 OSes.

---

## `v0.3.0` — Decoupled Frontend Engine, Native Instrument UI, Typography, Export Wizard & Git

Elevate the workbench into a calm, high-density engineering instrument where not every file is forced into a cell list:

- [ ] **Decoupled Frontend Editor Engine (Multi-View Workbench):** separate the backing file/document model from the view renderer (inspired by VS Code / `rscode`'s `TextFileModel` vs. `EditorPart` split). Plain `.py`, `.sql`, `.json`, `.toml`, and `.md` files open in a continuous CodeMirror 6 text buffer instead of being wrapped as cells, while `# %%` / `.ipynb` documents can toggle cleanly between **Notebook (cells)** and **Script (continuous)** views on the same file.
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
