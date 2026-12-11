import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AiCliProvider, CellType } from "../types";

export interface AiStreamCallbacks {
  onChunk: (text: string) => void;
  onDone: (res: { ok: boolean; text: string; error?: string | null }) => void;
}

interface AiChunkPayload {
  request_id: string;
  text: string;
}

interface AiDonePayload {
  request_id: string;
  ok: boolean;
  text: string;
  error?: string | null;
}

const activeHandlers = new Map<
  string,
  AiStreamCallbacks & { timer: ReturnType<typeof setTimeout> }
>();
let listenersInit: Promise<void> | null = null;
let reqCounter = 0;

function clearHandler(requestId: string) {
  const h = activeHandlers.get(requestId);
  if (h) {
    clearTimeout(h.timer);
    activeHandlers.delete(requestId);
  }
  return h;
}

function ensureAiListeners(): Promise<void> {
  if (listenersInit) return listenersInit;
  listenersInit = Promise.all([
    listen<AiChunkPayload>("ai-chunk", (ev) => {
      const handler = activeHandlers.get(ev.payload.request_id);
      if (handler) {
        handler.onChunk(ev.payload.text);
      }
    }),
    listen<AiDonePayload>("ai-done", (ev) => {
      const handler = clearHandler(ev.payload.request_id);
      if (handler) {
        handler.onDone({
          ok: ev.payload.ok,
          text: ev.payload.text,
          error: ev.payload.error,
        });
      }
    }),
  ])
    .then(() => undefined)
    .catch(() => {
      listenersInit = null;
    });
  return listenersInit;
}

export function nextAiRequestId(): string {
  reqCounter += 1;
  return `ai-${Date.now()}-${reqCounter}`;
}

export async function requestAiSuggestion(
  params: {
    requestId: string;
    provider: AiCliProvider;
    model: string;
    customCommand?: string;
    cellType: CellType;
    prefix: string;
    suffix: string;
    instruction?: string;
    priorCells?: string;
  },
  callbacks: AiStreamCallbacks
): Promise<void> {
  await ensureAiListeners();
  // Safety-net frontend timeout (48s) so loading indicator can never stick forever
  const timer = setTimeout(() => {
    const h = clearHandler(params.requestId);
    if (h) {
      invoke("ai_cancel", { requestId: params.requestId }).catch(() => {});
      h.onDone({
        ok: false,
        text: "",
        error: "Tiempo agotado esperando al CLI",
      });
    }
  }, 48_000);
  activeHandlers.set(params.requestId, { ...callbacks, timer });
  try {
    await invoke("ai_suggest", {
      req: {
        request_id: params.requestId,
        provider: params.provider,
        model: params.model.trim() || null,
        custom_command: params.customCommand?.trim() || null,
        cell_type: params.cellType === "sql" ? "sql" : "py",
        prefix: params.prefix,
        suffix: params.suffix,
        instruction: params.instruction?.trim() || null,
        prior_cells: params.priorCells || null,
        ram_context: null,
      },
    });
  } catch (err) {
    clearHandler(params.requestId);
    callbacks.onDone({
      ok: false,
      text: "",
      error: String(err),
    });
  }
}

export function cancelAiSuggestion(requestId: string | null): void {
  if (requestId) {
    clearHandler(requestId);
  }
  invoke("ai_cancel", { requestId: requestId ?? "" }).catch(() => {});
}
