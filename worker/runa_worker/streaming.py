"""Live stdout/stderr capture buffer that streams chunks over JSON-RPC notifications."""

import io
from typing import Any

from .adapters import EmitFn


class StreamingBuffer(io.TextIOBase):
    """Captures text like StringIO while forwarding chunks immediately via emit()."""

    def __init__(
        self,
        stream_name: str,
        emit: EmitFn | None = None,
        cell_id: str | None = None,
    ) -> None:
        self._stream_name = stream_name
        self._emit = emit
        self._cell_id = cell_id
        self._chunks: list[str] = []

    def write(self, s: str) -> int:
        if not s:
            return 0
        text = str(s)
        self._chunks.append(text)
        if self._emit is not None:
            payload: dict[str, Any] = {
                "stream": self._stream_name,
                "text": text,
            }
            if self._cell_id is not None:
                payload["cell_id"] = self._cell_id
            try:
                self._emit("worker/output", payload)
            except Exception:
                pass
        return len(text)

    def flush(self) -> None:
        return None

    def getvalue(self) -> str:
        return "".join(self._chunks)
