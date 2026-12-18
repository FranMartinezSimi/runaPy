import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DebugAction, DebugEvalResult, DebugPausedState } from "../types";

export function useDebugger(onPaused?: () => void) {
  const [breakpointsByCell, setBreakpointsByCell] = useState<
    Record<string, number[]>
  >({});
  const [debugPaused, setDebugPaused] = useState<DebugPausedState | null>(null);
  const [evalResult, setEvalResult] = useState<DebugEvalResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    let unlistenStopped: (() => void) | null = null;
    let unlistenContinued: (() => void) | null = null;

    const attach = async () => {
      const u1 = await listen<DebugPausedState>("debug-stopped", (ev) => {
        if (!cancelled) {
          setDebugPaused(ev.payload);
          setEvalResult(null);
          onPaused?.();
        }
      });
      if (cancelled) {
        u1();
        return;
      }
      unlistenStopped = u1;

      const u2 = await listen("debug-continued", () => {
        if (!cancelled) {
          setDebugPaused(null);
          setEvalResult(null);
        }
      });
      if (cancelled) {
        u2();
        return;
      }
      unlistenContinued = u2;
    };

    void attach();
    return () => {
      cancelled = true;
      unlistenStopped?.();
      unlistenContinued?.();
    };
  }, [onPaused]);

  const toggleBreakpoint = useCallback((cellId: string, line: number) => {
    setBreakpointsByCell((prev) => {
      const existing = prev[cellId] ?? [];
      const next = existing.includes(line)
        ? existing.filter((l) => l !== line)
        : [...existing, line].sort((a, b) => a - b);

      void invoke("debug_set_breakpoints", {
        sourceId: cellId,
        lines: next,
      }).catch(() => {});

      const copy = { ...prev };
      if (next.length === 0) {
        delete copy[cellId];
      } else {
        copy[cellId] = next;
      }
      return copy;
    });
  }, []);

  const sendDebugCommand = useCallback(
    async (action: DebugAction, expr?: string) => {
      try {
        const res = await invoke<DebugEvalResult>("debug_command", {
          action,
          expr: expr ?? null,
        });
        if (action === "evaluate") {
          setEvalResult(res);
        } else {
          setEvalResult(null);
        }
        return res;
      } catch (err) {
        const fail: DebugEvalResult = {
          ok: false,
          error_type: "DebugError",
          error_msg: String(err),
        };
        if (action === "evaluate") setEvalResult(fail);
        return fail;
      }
    },
    []
  );

  const clearAllBreakpoints = useCallback(() => {
    setBreakpointsByCell((prev) => {
      for (const cellId of Object.keys(prev)) {
        void invoke("debug_set_breakpoints", {
          sourceId: cellId,
          lines: [],
        }).catch(() => {});
      }
      return {};
    });
  }, []);

  return {
    breakpointsByCell,
    debugPaused,
    evalResult,
    toggleBreakpoint,
    clearAllBreakpoints,
    sendDebugCommand,
  };
}
