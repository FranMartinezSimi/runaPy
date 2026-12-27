import type { AppSettings } from "../types";

export const SETTINGS_KEY = "pyworkbench_settings";

export const DEFAULT_SETTINGS: AppSettings = {
  language: "en",
  theme: "dark",
  syntaxTheme: "auto",
  editorFontFamily: "JetBrains Mono",
  editorFontSize: 12.5,
  editorLigatures: true,
  terminalFontFamily: "JetBrains Mono",
  terminalFontSize: 12,
  defaultViewMode: "auto",
  showLineNumbers: true,
  wordWrap: true,
  lintStrict: false,
  defaultPythonVersion: "3.12",
  sqlOutputFormat: "pandas",
  sampleLimit: 5000,
  autoSaveOnRun: false,
  aiProvider: "auto",
  aiModel: "",
  aiCustomCommand: "",
  showTerminalAiLauncher: true,
};

export function loadSettings(
  storage?: Pick<Storage, "getItem"> | null
): AppSettings {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof localStorage !== "undefined"
          ? localStorage
          : null;
    const raw = store?.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { ...DEFAULT_SETTINGS, ...(parsed as Partial<AppSettings>) };
      }
    }
  } catch {
    // ignore malformed storage
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(
  settings: AppSettings,
  storage?: Pick<Storage, "setItem"> | null
): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof localStorage !== "undefined"
          ? localStorage
          : null;
    store?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota/availability errors
  }
}
