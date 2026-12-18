# `runa-worker` — Standalone Jupyter-less Notebook Engine (Protocol v2.0)

`runa_worker` is Runa's decoupled Python execution engine. It runs as an isolated process over a single **Unix Domain Socket** (macOS/Linux) or **loopback TCP** (`127.0.0.1` on Windows) using line-delimited **JSON-RPC 2.0 + push notifications** — with no Jupyter server, no IPython kernel, and no ZeroMQ sockets.

## Architecture

- **Main-thread execution, background control plane (`server.py`):**
  - Cell execution (`run_python`, `run_sql`, `reset`) runs on the main thread so POSIX `SIGINT` raises `KeyboardInterrupt` cleanly inside long-running cells and Matplotlib/C-extensions stay main-thread safe.
  - Socket `accept()` and control RPCs (`ping`, `debug_set_breakpoints`, `debug_command`, `debug_state`) run on lightweight daemon threads, responding in `<1 ms` even while a cell is executing or paused in a breakpoint.
- **Live streaming (`streaming.py`):** emits `worker/output` JSON-RPC notifications (no `"id"`) in real time while preserving the complete `stdout`/`stderr` in the final response.
- **DAP-aligned Debugger (`debugger.py`):** zero-dependency interactive debugger over Python's stdlib `bdb.Bdb` supporting cell & workspace breakpoints, `continue`, `next` (Step Over), `stepIn`, `stepOut`, `stop`, call stacks, DataFrame-aware locals, and frame expression evaluation (`evaluate`).
- **Pluggable Adapters (`adapters.py`):** register custom `OutputAdapter` serializers on `engine.adapters` or swap the `DebugAdapter` backend without touching the transport or UI.

## Running Standalone

```bash
# Unix Domain Socket (macOS / Linux)
uv run --project worker python -m runa_worker --socket /tmp/runa-engine.sock

# Loopback TCP (Windows / cross-platform)
uv run --project worker python -m runa_worker --socket tcp://127.0.0.1:45123
```

See [`../docs/IPC_CONTRACTS.md`](../docs/IPC_CONTRACTS.md) for the complete JSON-RPC 2.0 method and push-notification specification.
