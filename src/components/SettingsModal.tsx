import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Database,
  Palette,
  RefreshCw,
  Settings,
  Sparkles,
  Terminal,
  Type,
  X,
} from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type {
  AiCliInfo,
  AiCliProvider,
  AppSettings,
  DocumentViewMode,
  Language,
  PythonVersionOption,
  SyntaxThemeId,
  ThemeId,
  WorkerStatus,
} from "../types";

type SettingsSection = "appearance" | "environments" | "ai" | "execution";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  worker: WorkerStatus;
  workspaceDir: string;
  envPyVersion: PythonVersionOption;
  envBusy: boolean;
  aiClis: AiCliInfo[];
  onRefreshAiClis: () => void;
  onChangeEnvPyVersion: (v: PythonVersionOption) => void;
  onInitProjectEnv: (pyVer?: PythonVersionOption) => void;
  onUseBaseEnv: () => void;
}

const DEFAULT_FONTS = [
  "JetBrains Mono",
  "SF Mono",
  "Fira Code",
  "Cascadia Code",
  "Menlo",
  "Consolas",
];

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  worker,
  workspaceDir,
  envPyVersion,
  envBusy,
  aiClis,
  onRefreshAiClis,
  onChangeEnvPyVersion,
  onInitProjectEnv,
  onUseBaseEnv,
}: SettingsModalProps) {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [systemFonts, setSystemFonts] = useState<string[]>(DEFAULT_FONTS);
  const [testingCli, setTestingCli] = useState(false);
  const [cliTestMsg, setCliTestMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    invoke<string[]>("list_system_monospace_fonts")
      .then((fonts) => {
        if (!cancelled && Array.isArray(fonts) && fonts.length > 0) {
          setSystemFonts(fonts);
        }
      })
      .catch(() => {});

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const fontChoices = systemFonts.includes(settings.editorFontFamily)
    ? systemFonts
    : [settings.editorFontFamily, ...systemFonts];
  const termFontChoices = systemFonts.includes(settings.terminalFontFamily)
    ? systemFonts
    : [settings.terminalFontFamily, ...systemFonts];

  const handleTestAiCli = async () => {
    setTestingCli(true);
    setCliTestMsg(null);
    try {
      const msg = await invoke<string>("ai_test_cli", {
        provider: settings.aiProvider,
        customCommand: settings.aiCustomCommand || null,
      });
      setCliTestMsg({ ok: true, text: msg });
    } catch (err) {
      setCliTestMsg({ ok: false, text: String(err) });
    } finally {
      setTestingCli(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("settings.title")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings-modal">
        <div className="settings-modal-head">
          <div className="settings-modal-title">
            <Settings size={15} className="settings-accent-icon" />
            <strong>{t("settings.title")}</strong>
            <span className="settings-kbd">⌘,</span>
          </div>
          <button
            className="icon-mini"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        <div className="settings-modal-body">
          <nav className="settings-modal-nav">
            <button
              className={`settings-nav-item ${section === "appearance" ? "active" : ""}`}
              onClick={() => setSection("appearance")}
            >
              <Type size={14} /> {t("settings.navAppearance")}
            </button>
            <button
              className={`settings-nav-item ${section === "execution" ? "active" : ""}`}
              onClick={() => setSection("execution")}
            >
              <Database size={14} /> {t("settings.navExecution")}
            </button>
            <button
              className={`settings-nav-item ${section === "environments" ? "active" : ""}`}
              onClick={() => setSection("environments")}
            >
              <Terminal size={14} /> {t("settings.navEnvironments")}
            </button>
            <button
              className={`settings-nav-item ${section === "ai" ? "active" : ""}`}
              onClick={() => setSection("ai")}
            >
              <Sparkles size={14} /> {t("settings.navAi")}
            </button>
          </nav>

          <div className="settings-modal-content">
            {section === "appearance" && (
              <>
                <div className="settings-section-label">
                  <Palette size={12} /> {t("settings.secThemeSyntax")}
                </div>
                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.theme")}</span>
                    <select
                      className="conn-input"
                      value={settings.theme}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          theme: e.target.value as ThemeId,
                        }))
                      }
                    >
                      <option value="dark">Zinc Dark (Sharp Default)</option>
                      <option value="light">Zinc Light (Technical Paper)</option>
                      <option value="tokyo-night">Tokyo Night</option>
                      <option value="catppuccin">Catppuccin Mocha</option>
                      <option value="gruvbox">Gruvbox Dark</option>
                      <option value="dracula">Dracula</option>
                      <option value="nord">Nord</option>
                      <option value="monokai">Monokai</option>
                      <option value="midnight">Midnight</option>
                      <option value="solarized-dark">Solarized Dark</option>
                    </select>
                  </label>

                  <label className="settings-field">
                    <span>{t("settings.syntaxTheme")}</span>
                    <select
                      className="conn-input"
                      value={settings.syntaxTheme}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          syntaxTheme: e.target.value as SyntaxThemeId,
                        }))
                      }
                    >
                      <option value="auto">{t("settings.syntaxAuto")}</option>
                      <option value="one-dark">One Dark</option>
                      <option value="tokyo-night">Tokyo Night</option>
                      <option value="catppuccin">Catppuccin Mocha</option>
                      <option value="gruvbox">Gruvbox</option>
                      <option value="github-light">GitHub Light</option>
                    </select>
                  </label>
                </div>

                <div className="settings-section-label">
                  <Type size={12} /> {t("settings.secTypography")}
                </div>
                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.editorFont")}</span>
                    <select
                      className="conn-input"
                      value={settings.editorFontFamily}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          editorFontFamily: e.target.value,
                        }))
                      }
                    >
                      {fontChoices.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="settings-field">
                    <span>{t("settings.fontSize")} ({settings.editorFontSize} px)</span>
                    <input
                      type="range"
                      min={11}
                      max={18}
                      step={0.5}
                      value={settings.editorFontSize}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          editorFontSize: Number(e.target.value),
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.terminalFont")}</span>
                    <select
                      className="conn-input"
                      value={settings.terminalFontFamily}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          terminalFontFamily: e.target.value,
                        }))
                      }
                    >
                      {termFontChoices.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="settings-field">
                    <span>{t("settings.terminalFontSize")} ({settings.terminalFontSize} px)</span>
                    <input
                      type="range"
                      min={10}
                      max={17}
                      step={0.5}
                      value={settings.terminalFontSize}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          terminalFontSize: Number(e.target.value),
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="settings-toggle-card">
                  <div>
                    <div className="settings-toggle-title">
                      {t("settings.ligatures")}
                    </div>
                    <div
                      className="settings-lig-preview"
                      style={{
                        fontFamily: `'${settings.editorFontFamily}', monospace`,
                        fontVariantLigatures: settings.editorLigatures
                          ? "normal"
                          : "none",
                      }}
                    >
                      != === =&gt; -&gt; &gt;= &lt;= |&gt; ::
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.editorLigatures}
                    onChange={(e) =>
                      onUpdateSettings((s) => ({
                        ...s,
                        editorLigatures: e.target.checked,
                      }))
                    }
                  />
                </div>

                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.language")}</span>
                    <select
                      className="conn-input"
                      value={settings.language}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          language: e.target.value as Language,
                        }))
                      }
                    >
                      <option value="en">English (Default)</option>
                      <option value="es">Español</option>
                    </select>
                  </label>

                  <label className="settings-field">
                    <span>{t("settings.defaultViewMode")}</span>
                    <select
                      className="conn-input"
                      value={settings.defaultViewMode}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          defaultViewMode: e.target.value as
                            | "auto"
                            | DocumentViewMode,
                        }))
                      }
                    >
                      <option value="auto">{t("settings.viewAuto")}</option>
                      <option value="cells">Cells (Notebook)</option>
                      <option value="script">Script (Continuous)</option>
                    </select>
                  </label>
                </div>
              </>
            )}

            {section === "execution" && (
              <>
                <div className="settings-section-label">
                  {t("settings.execution")}
                </div>
                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.sqlOutput")}</span>
                    <select
                      className="conn-input"
                      value={settings.sqlOutputFormat}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          sqlOutputFormat: e.target.value as "pandas" | "polars",
                        }))
                      }
                    >
                      <option value="pandas">Pandas DataFrame</option>
                      <option value="polars">Polars DataFrame</option>
                    </select>
                  </label>
                  <label className="settings-field">
                    <span>{t("settings.sampleLimit")}</span>
                    <select
                      className="conn-input"
                      value={settings.sampleLimit}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          sampleLimit: Number(e.target.value),
                        }))
                      }
                    >
                      <option value={1000}>1,000</option>
                      <option value={5000}>5,000</option>
                      <option value={10000}>10,000</option>
                      <option value={50000}>50,000</option>
                    </select>
                  </label>
                </div>

                <label className="settings-check-row">
                  <input
                    type="checkbox"
                    checked={settings.showLineNumbers}
                    onChange={(e) =>
                      onUpdateSettings((s) => ({
                        ...s,
                        showLineNumbers: e.target.checked,
                      }))
                    }
                  />
                  <span>{t("settings.lineNumbers")}</span>
                </label>
                <label className="settings-check-row">
                  <input
                    type="checkbox"
                    checked={settings.wordWrap}
                    onChange={(e) =>
                      onUpdateSettings((s) => ({
                        ...s,
                        wordWrap: e.target.checked,
                      }))
                    }
                  />
                  <span>{t("settings.wordWrap")}</span>
                </label>
                <label className="settings-check-row">
                  <input
                    type="checkbox"
                    checked={settings.lintStrict}
                    onChange={(e) =>
                      onUpdateSettings((s) => ({
                        ...s,
                        lintStrict: e.target.checked,
                      }))
                    }
                  />
                  <span>{t("settings.lintStrict")}</span>
                </label>
                <label className="settings-check-row">
                  <input
                    type="checkbox"
                    checked={settings.autoSaveOnRun}
                    onChange={(e) =>
                      onUpdateSettings((s) => ({
                        ...s,
                        autoSaveOnRun: e.target.checked,
                      }))
                    }
                  />
                  <span>{t("settings.autoSave")}</span>
                </label>
              </>
            )}

            {section === "environments" && (
              <>
                <div className="settings-section-label">
                  {t("settings.envSection")}
                </div>
                <div className="env-card">
                  <div className="env-card-title">{worker.env_label}</div>
                  <div className="env-card-sub">
                    Python {worker.python_version ?? "—"} ·{" "}
                    {workspaceDir || t("settings.envInMemory")}
                  </div>
                </div>
                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.envPyForFolder")}</span>
                    <select
                      className="conn-input"
                      value={envPyVersion}
                      onChange={(e) =>
                        onChangeEnvPyVersion(
                          e.target.value as PythonVersionOption
                        )
                      }
                    >
                      <option value="3.11">Python 3.11</option>
                      <option value="3.12">Python 3.12</option>
                      <option value="3.13">Python 3.13</option>
                      <option value="3.14">Python 3.14</option>
                    </select>
                  </label>
                </div>
                <div className="settings-env-actions">
                  <button
                    className="btn primary"
                    disabled={envBusy || !workspaceDir}
                    onClick={() => onInitProjectEnv(envPyVersion)}
                  >
                    {t("settings.envCreateBtn", { ver: envPyVersion })}
                  </button>
                  <button
                    className="btn"
                    disabled={envBusy}
                    onClick={onUseBaseEnv}
                  >
                    {t("settings.envBackToBase")}
                  </button>
                </div>
              </>
            )}

            {section === "ai" && (
              <>
                <div className="settings-section-label">
                  {t("settings.aiSection")}
                </div>
                <div className="settings-grid-2">
                  <label className="settings-field">
                    <span>{t("settings.aiCliLabel")}</span>
                    <select
                      className="conn-input"
                      value={settings.aiProvider}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          aiProvider: e.target.value as AiCliProvider,
                        }))
                      }
                    >
                      <option value="auto">
                        {t("settings.aiAuto", {
                          detected:
                            aiClis.find((c) => c.available)?.label ??
                            t("settings.aiNone"),
                        })}
                      </option>
                      <option value="claude">Claude Code (claude)</option>
                      <option value="codex">Codex CLI (codex)</option>
                      <option value="opencode">OpenCode (opencode)</option>
                      <option value="agy">Antigravity (agy)</option>
                      <option value="gemini">Gemini CLI (gemini)</option>
                      <option value="ollama">Ollama (ollama)</option>
                      <option value="custom">{t("settings.aiCustomOption")}</option>
                      <option value="off">{t("settings.aiOff")}</option>
                    </select>
                  </label>
                  <label className="settings-field">
                    <span>{t("settings.aiModelLabel")}</span>
                    <input
                      className="conn-input"
                      type="text"
                      value={settings.aiModel}
                      placeholder={t("settings.aiModelDefault")}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          aiModel: e.target.value,
                        }))
                      }
                    />
                  </label>
                </div>
                {settings.aiProvider === "custom" && (
                  <label className="settings-field">
                    <span>{t("settings.aiCustomLabel")}</span>
                    <input
                      className="conn-input"
                      type="text"
                      value={settings.aiCustomCommand}
                      placeholder={t("settings.aiCustomPlaceholder")}
                      onChange={(e) =>
                        onUpdateSettings((s) => ({
                          ...s,
                          aiCustomCommand: e.target.value,
                        }))
                      }
                    />
                  </label>
                )}
                <div className="settings-env-actions">
                  <button
                    className="btn"
                    disabled={testingCli}
                    onClick={() => void handleTestAiCli()}
                  >
                    {testingCli
                      ? t("settings.aiTesting")
                      : t("settings.aiTestBtn")}
                  </button>
                  <button className="btn" onClick={onRefreshAiClis}>
                    <RefreshCw size={12} /> {t("settings.aiRedetectBtn")}
                  </button>
                </div>
                {cliTestMsg && (
                  <div
                    className={`ai-test-banner ${cliTestMsg.ok ? "ok" : "err"}`}
                  >
                    {cliTestMsg.text}
                  </div>
                )}
                <div className="settings-cli-detected">
                  {aiClis.map((c) => (
                    <span
                      key={c.id}
                      className={`cli-chip ${c.available ? "on" : "off"}`}
                    >
                      {c.available ? "●" : "○"} {c.label}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="settings-modal-foot">
          <span className="settings-foot-hint">
            {t("settings.savedLocally")}
          </span>
          <button className="btn primary" onClick={onClose}>
            {t("settings.done")}
          </button>
        </div>
      </div>
    </div>
  );
}
