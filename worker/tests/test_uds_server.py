import json
import os
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path

WORKER_MAIN = Path(__file__).resolve().parents[1] / "main.py"


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_for_endpoint(endpoint: str, proc: subprocess.Popen, timeout: float = 10.0) -> None:
    is_tcp = endpoint.startswith("tcp://")
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            stderr = proc.stderr.read().decode("utf-8", errors="replace") if proc.stderr else ""
            raise RuntimeError(f"Worker exited early ({proc.returncode}): {stderr}")
        if is_tcp:
            host, port_s = endpoint[len("tcp://") :].rsplit(":", 1)
            try:
                with socket.create_connection((host, int(port_s)), timeout=0.5):
                    return
            except OSError:
                pass
        elif os.path.exists(endpoint):
            try:
                with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
                    s.connect(endpoint)
                return
            except OSError:
                pass
        time.sleep(0.05)
    raise TimeoutError(f"Worker socket did not become ready at {endpoint}")


def test_uds_jsonrpc_server_end_to_end():
    is_windows = os.name == "nt"
    if is_windows:
        port = _pick_free_port()
        endpoint = f"tcp://127.0.0.1:{port}"
    else:
        # macOS AF_UNIX sun_path limit is 104 bytes; keep socket path short under /tmp
        sock_path = Path(f"/tmp/runa_test_{os.getpid()}.sock")
        if sock_path.exists():
            sock_path.unlink()
        endpoint = str(sock_path)

    proc = subprocess.Popen(
        [sys.executable, str(WORKER_MAIN), "--socket", endpoint],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        _wait_for_endpoint(endpoint, proc)
        if is_windows:
            client = socket.create_connection(("127.0.0.1", port), timeout=5.0)
        else:
            client = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            client.connect(endpoint)
        with client:
            reader = client.makefile("r", encoding="utf-8")
            writer = client.makefile("w", encoding="utf-8")

            def rpc(req: dict) -> dict:
                writer.write(json.dumps(req) + "\n")
                writer.flush()
                line = reader.readline()
                assert line, "Expected JSON-RPC response line"
                return json.loads(line)

            # 1. ping
            r_ping = rpc({"jsonrpc": "2.0", "id": 1, "method": "ping"})
            assert r_ping["id"] == 1
            assert r_ping["result"]["status"] == "ok"

            # 2. blank line ignored + invalid JSON -> -32700
            writer.write("\nnot valid json\n")
            writer.flush()
            r_bad = json.loads(reader.readline())
            assert r_bad["id"] is None
            assert r_bad["error"]["code"] == -32700

            # 3. run_python -> create DataFrame
            r_py = rpc(
                {
                    "jsonrpc": "2.0",
                    "id": 2,
                    "method": "run_python",
                    "params": {"code": "items = pd.DataFrame({'k': [3, 1, 2], 'v': ['c', 'a', 'b']})\nitems"},
                }
            )
            assert r_py["result"]["ok"] is True
            assert r_py["result"]["kind"] == "table"
            assert r_py["result"]["total_rows"] == 3

            # 4. run_sql -> query DataFrame
            r_sql = rpc(
                {
                    "jsonrpc": "2.0",
                    "id": 3,
                    "method": "run_sql",
                    "params": {"sql": "SELECT * FROM items WHERE k >= 2 ORDER BY k", "out_var": "filtered"},
                }
            )
            assert r_sql["result"]["ok"] is True
            assert r_sql["result"]["rows"] == [[2, "b"], [3, "c"]]

            # 5. fetch_rows with sorting
            r_rows = rpc(
                {
                    "jsonrpc": "2.0",
                    "id": 4,
                    "method": "fetch_rows",
                    "params": {"var_name": "items", "offset": 0, "limit": 2, "sort_by": "k", "sort_dir": "asc"},
                }
            )
            assert r_rows["result"]["ok"] is True
            assert r_rows["result"]["rows"] == [[1, "a"], [2, "b"]]

            # 6. list_vars
            r_vars = rpc({"jsonrpc": "2.0", "id": 5, "method": "list_vars"})
            names = {v["name"] for v in r_vars["result"]["vars"]}
            assert {"items", "filtered"} <= names

            # 7. unknown method -> -32601
            r_unk = rpc({"jsonrpc": "2.0", "id": 6, "method": "bogus_method"})
            assert r_unk["error"]["code"] == -32601
    finally:
        if is_windows:
            proc.terminate()
        else:
            proc.send_signal(signal.SIGTERM)
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)

    if not is_windows:
        assert not os.path.exists(endpoint)
