import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AiCliInfo, AppSettings } from "../types";

export function useAiCli(settings: AppSettings) {
  const [aiClis, setAiClis] = useState<AiCliInfo[]>([]);

  const refreshAiClis = async () => {
    try {
      const list = await invoke<AiCliInfo[]>("ai_detect_clis");
      if (Array.isArray(list)) setAiClis(list);
    } catch {
      // ignore detection error
    }
  };

  useEffect(() => {
    void refreshAiClis();
  }, []);

  const aiEnabled = useMemo(() => {
    if (settings.aiProvider === "off") return false;
    if (settings.aiProvider === "custom") {
      return settings.aiCustomCommand.trim().length > 0;
    }
    if (settings.aiProvider === "auto") {
      return aiClis.some((c) => c.available);
    }
    return aiClis.some((c) => c.id === settings.aiProvider && c.available);
  }, [settings.aiProvider, settings.aiCustomCommand, aiClis]);

  const terminalAiLauncher = useMemo(() => {
    if (!settings.showTerminalAiLauncher || !aiEnabled) return null;
    if (settings.aiProvider === "custom") {
      const bin = settings.aiCustomCommand.trim().split(/\s+/)[0];
      return bin ? { label: bin, cmd: bin } : null;
    }
    const chosen =
      settings.aiProvider === "auto"
        ? aiClis.find((c) => c.available)
        : aiClis.find((c) => c.id === settings.aiProvider && c.available);
    if (!chosen) return null;
    if (chosen.id === "ollama") {
      const model = settings.aiModel.trim() || "qwen2.5-coder:3b";
      return { label: "ollama", cmd: `ollama run ${model}` };
    }
    return { label: chosen.id, cmd: chosen.id };
  }, [
    settings.showTerminalAiLauncher,
    settings.aiProvider,
    settings.aiCustomCommand,
    settings.aiModel,
    aiEnabled,
    aiClis,
  ]);

  return {
    aiClis,
    refreshAiClis,
    aiEnabled,
    terminalAiLauncher,
  };
}
