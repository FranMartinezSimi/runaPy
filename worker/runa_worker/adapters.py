"""Pluggable adapter boundaries for Runa Engine v2 (output renderers & debuggers)."""

from typing import Any, Callable, Protocol

PROTOCOL_VERSION = "2.0"

EmitFn = Callable[[str, dict[str, Any]], None]


class OutputAdapter(Protocol):
    """Optional custom rich output serializer registered on a WorkerEngine."""

    name: str

    def can_handle(self, obj: Any) -> bool: ...

    def serialize(self, obj: Any, var_name: str | None) -> dict[str, Any]: ...


class DebugAdapter(Protocol):
    """DAP-aligned debugger interface decoupled from the execution engine."""

    @property
    def is_paused(self) -> bool: ...

    def set_breakpoints(self, source_id: str, lines: list[int]) -> list[int]: ...

    def has_breakpoints(self) -> bool: ...

    def command(self, action: str, expr: str | None = None) -> dict[str, Any]: ...

    def abort(self) -> None: ...


class AdapterRegistry:
    """Registry holding pluggable output renderers for standalone engine reuse."""

    def __init__(self) -> None:
        self._output_adapters: list[OutputAdapter] = []

    def register_output_adapter(self, adapter: OutputAdapter) -> None:
        self._output_adapters = [
            a for a in self._output_adapters if a.name != adapter.name
        ]
        self._output_adapters.append(adapter)

    def try_serialize(
        self, obj: Any, var_name: str | None
    ) -> dict[str, Any] | None:
        for adapter in self._output_adapters:
            try:
                if adapter.can_handle(obj):
                    return adapter.serialize(obj, var_name)
            except Exception:
                continue
        return None

    def list_output_adapters(self) -> list[str]:
        return [a.name for a in self._output_adapters]
