"""Tests for Worker v2 streaming output, DAP debugger, and pluggable output adapters."""

import threading
import time
from typing import Any

import pytest

from runa_worker.engine import WorkerEngine


class TestStreamingAndAdapters:
    def test_streaming_stdout_emits_live_chunks_and_preserves_final_stdout(self):
        engine = WorkerEngine()
        events: list[tuple[str, dict[str, Any]]] = []

        def emit(method: str, params: dict[str, Any]) -> None:
            events.append((method, params))

        res = engine.run_python(
            {"code": "print('alpha')\nprint('beta')", "cell_id": "c7"},
            emit=emit,
        )
        assert res["ok"] is True
        assert "alpha" in res["stdout"]
        assert "beta" in res["stdout"]

        out_events = [p for m, p in events if m == "worker/output"]
        assert len(out_events) >= 2
        assert all(p["stream"] == "stdout" for p in out_events)
        assert all(p["cell_id"] == "c7" for p in out_events)
        combined = "".join(p["text"] for p in out_events)
        assert "alpha" in combined and "beta" in combined

    def test_custom_output_adapter_registration_and_ping_protocol_v2(self):
        engine = WorkerEngine()

        class MetricCard:
            def __init__(self, label: str, score: float) -> None:
                self.label = label
                self.score = score

        class MetricCardAdapter:
            name = "metric_card"

            def can_handle(self, obj: Any) -> bool:
                return isinstance(obj, MetricCard)

            def serialize(self, obj: Any, var_name: str | None) -> dict[str, Any]:
                return {
                    "kind": "html",
                    "html_output": f"<div>{obj.label}: {obj.score}</div>",
                    **({"var_name": var_name} if var_name else {}),
                }

        engine.adapters.register_output_adapter(MetricCardAdapter())
        engine.namespace["MetricCard"] = MetricCard

        ping = engine.dispatch({"jsonrpc": "2.0", "id": 1, "method": "ping"})
        assert ping["result"]["protocol_version"] == "2.0"
        assert "metric_card" in ping["result"]["adapters"]

        res = engine.run_python({"code": "card = MetricCard('AUC', 0.94)\ncard"})
        assert res["ok"] is True
        assert res["kind"] == "html"
        assert res["html_output"] == "<div>AUC: 0.94</div>"
        assert res["var_name"] == "card"


class TestDapDebugger:
    def test_breakpoint_pause_locals_evaluate_step_and_continue(self):
        engine = WorkerEngine()
        events: list[tuple[str, dict[str, Any]]] = []
        paused_evt = threading.Event()

        def emit(method: str, params: dict[str, Any]) -> None:
            events.append((method, params))
            if method == "debug/stopped":
                paused_evt.set()

        # Set breakpoint on line 3 of cell "c2"
        bp_res = engine.debug_set_breakpoints({"source_id": "c2", "lines": [3]})
        assert bp_res == {"ok": True, "source_id": "c2", "lines": [3]}

        code = (
            "df = pd.DataFrame({'v': [10, 20, 30]})\n"
            "total = int(df['v'].sum())\n"
            "doubled = total * 2\n"
            "doubled\n"
        )
        result_box: dict[str, Any] = {}

        # Normal Play (debug=False) ignores breakpoints and runs straight through
        fast_res = engine.run_python({"code": "x_fast = 42\nx_fast", "cell_id": "c2"})
        assert fast_res["ok"] is True
        assert fast_res["value_repr"] == "42"

        def _worker():
            result_box["res"] = engine.run_python(
                {"code": code, "cell_id": "c2", "debug": True},
                emit=emit,
            )

        t = threading.Thread(target=_worker, daemon=True)
        t.start()

        assert paused_evt.wait(timeout=5.0), "Debugger never paused at breakpoint"
        stopped = [p for m, p in events if m == "debug/stopped"][-1]
        assert stopped["reason"] == "breakpoint"
        assert stopped["cell_id"] == "c2"
        assert stopped["line"] == 3
        local_map = {item["name"]: item for item in stopped["locals"]}
        assert local_map["total"]["value"] == "60"
        assert local_map["df"]["dtype"] == "DataFrame"
        assert local_map["df"]["is_tabular"] is True

        # Evaluate expression in paused frame
        eval_res = engine.debug_command({"action": "evaluate", "expr": "total + 5"})
        assert eval_res["ok"] is True
        assert eval_res["value"] == "65"
        assert engine.debugger.is_paused is True

        # Step Over (next) to line 4
        paused_evt.clear()
        step_res = engine.debug_command({"action": "next"})
        assert step_res["ok"] is True
        assert paused_evt.wait(timeout=5.0), "Debugger never paused on next line"
        stopped2 = [p for m, p in events if m == "debug/stopped"][-1]
        assert stopped2["line"] == 4
        assert stopped2["reason"] == "step"

        # Continue to finish
        cont_res = engine.debug_command({"action": "continue"})
        assert cont_res["ok"] is True
        t.join(timeout=5.0)
        assert not t.is_alive()
        assert result_box["res"]["ok"] is True
        assert result_box["res"]["value_repr"] == "120"

    def test_step_into_function_and_stop_preserves_ram(self):
        engine = WorkerEngine()
        engine.run_python({"code": "kept = 999"})

        events: list[tuple[str, dict[str, Any]]] = []
        paused_evt = threading.Event()

        def emit(method: str, params: dict[str, Any]) -> None:
            events.append((method, params))
            if method == "debug/stopped":
                paused_evt.set()

        engine.debug_set_breakpoints({"source_id": "c3", "lines": [4]})
        code = (
            "def compute(n):\n"
            "    inner = n + 1\n"
            "    return inner * 10\n"
            "ans = compute(4)\n"
        )
        result_box: dict[str, Any] = {}

        def _worker():
            result_box["res"] = engine.run_python(
                {"code": code, "cell_id": "c3", "debug": True},
                emit=emit,
            )

        t = threading.Thread(target=_worker, daemon=True)
        t.start()

        assert paused_evt.wait(timeout=5.0)
        paused_evt.clear()
        engine.debug_command({"action": "stepIn"})
        assert paused_evt.wait(timeout=5.0)
        stopped_inside = [p for m, p in events if m == "debug/stopped"][-1]
        assert stopped_inside["stackFrames"][0]["name"] == "compute"
        assert len(stopped_inside["stackFrames"]) >= 2

        # Abort debug session cleanly — previous RAM variable must remain intact
        engine.debug_command({"action": "stop"})
        t.join(timeout=5.0)
        assert not t.is_alive()
        assert result_box["res"]["ok"] is False
        assert result_box["res"]["error_type"] == "KeyboardInterrupt"
        assert engine.namespace["kept"] == 999
