import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../../lib/i18nContext";
import type {
  AiCliInfo,
  AiCliProvider,
  AppSettings,
  Language,
  PythonVersionOption,
  ThemeId,
  WorkerStatus,
} from "../../types";

interface SettingsDrawerProps {
  settings: AppSettings;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  worker: WorkerStatus;
  workspaceDir: string;
  envPyVersion: PythonVersionOption;
  envBusy: boolean;
  aiClis: AiCliInfo[];
  onRefreshAiClis: () => void;
  onChangeEnvPyVersion: (ver: PythonVersionOption) => void;
  onInitProjectEnv: (pyVer: PythonVersionOption) => void;
  onUseBaseEnv: () => void;
}

export function SettingsDrawer({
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
}: SettingsDrawerProps) {
  const { t } = useI18n();
  const detectedNames = aiClis.filter((c) => c.available).map((c) => c.id);
  const [aiTestStatus, setAiTestStatus] = useState<{
    ok: boolean;
    msg: string;
  } | null>(null);
  const [aiTesting, setAiTesting] = useState(false);

  const handleTestAiCli = async () => {
    setAiTesting(true);
    setAiTestStatus(null);
    try {
      const msg = await invoke<string>("ai_test_cli", {
        provider: settings.aiProvider,
        customCommand: settings.aiCustomCommand || null,
      });
      setAiTestStatus({ ok: true, msg });
    } catch (err) {
      setAiTestStatus({ ok: false, msg: String(err) });
    } finally {
      setAiTesting(false);
    }
  };

  return (
    <div className="drawer-body">
      <div className="drawer-title">{t("settings.title")}</div>

      <div className="section-head">{t("settings.appearance")}</div>
      <div className="setting-group">
        <label>{t("settings.language")}</label>
        <select
          value={settings.language}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              language: e.target.value as Language,
            }))
          }
        >
          <option value="en">English</option>
          <option value="es">Español</option>
        </select>
      </div>

      <div className="setting-group">
        <label>{t("settings.theme")}</label>
        <select
          value={settings.theme}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              theme: e.target.value as ThemeId,
            }))
          }
        >
          <option value="dark">{t("settings.themeDark")}</option>
          <option value="midnight">{t("settings.themeMidnight")}</option>
          <option value="dracula">Dracula</option>
          <option value="tokyo-night">Tokyo Night</option>
          <option value="nord">Nord</option>
          <option value="monokai">Monokai</option>
          <option value="gruvbox">Gruvbox Dark</option>
          <option value="catppuccin">Catppuccin Mocha</option>
          <option value="solarized-dark">Solarized Dark</option>
          <option value="light">{t("settings.themeLight")}</option>
        </select>
      </div>

      <div className="setting-group">
        <label>{t("settings.editorFont")}</label>
        <select
          value={settings.editorFontFamily}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              editorFontFamily: e.target.value as
                | "JetBrains Mono"
                | "SF Mono"
                | "Fira Code",
            }))
          }
        >
          <option value="JetBrains Mono">JetBrains Mono</option>
          <option value="SF Mono">SF Mono / Menlo</option>
          <option value="Fira Code">Fira Code</option>
        </select>
      </div>

      <div className="setting-group">
        <label>{t("settings.fontSize")}</label>
        <select
          value={settings.editorFontSize}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              editorFontSize: Number(e.target.value),
            }))
          }
        >
          <option value={11.5}>{t("settings.fontCompact")}</option>
          <option value={12.5}>{t("settings.fontNormal")}</option>
          <option value={14}>{t("settings.fontLarge")}</option>
          <option value={15.5}>{t("settings.fontXLarge")}</option>
        </select>
      </div>

      <label className="check-row">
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

      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.wordWrap}
          onChange={(e) =>
            onUpdateSettings((s) => ({ ...s, wordWrap: e.target.checked }))
          }
        />
        <span>{t("settings.wordWrap")}</span>
      </label>

      <label className="check-row" title={t("settings.lintStrictTitle")}>
        <input
          type="checkbox"
          checked={settings.lintStrict}
          onChange={(e) =>
            onUpdateSettings((s) => ({ ...s, lintStrict: e.target.checked }))
          }
        />
        <span>{t("settings.lintStrict")}</span>
      </label>

      <div className="section-head">{t("settings.execution")}</div>
      <div className="setting-group">
        <label>{t("settings.defaultPy")}</label>
        <select
          value={settings.defaultPythonVersion}
          onChange={(e) => {
            const v = e.target.value as PythonVersionOption;
            onUpdateSettings((s) => ({ ...s, defaultPythonVersion: v }));
            onChangeEnvPyVersion(v);
          }}
        >
          <option value="3.11">{t("settings.py311Short")}</option>
          <option value="3.12">{t("settings.py312Short")}</option>
          <option value="3.13">Python 3.13</option>
          <option value="3.14">Python 3.14</option>
        </select>
      </div>

      <div className="setting-group">
        <label>{t("settings.sqlOutput")}</label>
        <select
          value={settings.sqlOutputFormat}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              sqlOutputFormat: e.target.value as "pandas" | "polars",
            }))
          }
        >
          <option value="pandas">Pandas DataFrame</option>
          <option value="polars">Polars DataFrame (zero-copy)</option>
        </select>
      </div>

      <div className="setting-group">
        <label>{t("settings.sampleLimit")}</label>
        <select
          value={settings.sampleLimit}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              sampleLimit: Number(e.target.value),
            }))
          }
        >
          <option value={1000}>
            {t("settings.rowsCount", { count: "1,000" })}
          </option>
          <option value={5000}>
            {t("settings.rowsCount", { count: "5,000" })}
          </option>
          <option value={10000}>
            {t("settings.rowsCount", { count: "10,000" })}
          </option>
          <option value={25000}>
            {t("settings.rowsCount", { count: "25,000" })}
          </option>
        </select>
      </div>

      <label className="check-row">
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

      <div className="drawer-section">
        <div className="section-head">{t("settings.aiSection")}</div>
        <div className="setting-group">
          <label>{t("settings.aiCliLabel")}</label>
          <select
            value={settings.aiProvider}
            onChange={(e) => {
              setAiTestStatus(null);
              onUpdateSettings((s) => ({
                ...s,
                aiProvider: e.target.value as AiCliProvider,
              }));
            }}
          >
            <option value="auto">
              {t("settings.aiAuto", {
                detected:
                  detectedNames.length > 0
                    ? detectedNames[0]
                    : t("settings.aiNone"),
              })}
            </option>
            <option value="claude">Claude Code CLI (claude)</option>
            <option value="codex">Codex CLI (codex)</option>
            <option value="opencode">OpenCode CLI (opencode)</option>
            <option value="agy">Antigravity CLI (agy)</option>
            <option value="gemini">Gemini CLI (gemini)</option>
            <option value="ollama">Ollama (local)</option>
            <option value="custom">{t("settings.aiCustomOption")}</option>
            <option value="off">{t("settings.aiOff")}</option>
          </select>
        </div>
        {settings.aiProvider === "custom" ? (
          <div className="setting-group">
            <label>{t("settings.aiCustomLabel")}</label>
            <input
              type="text"
              className="setting-input"
              value={settings.aiCustomCommand}
              placeholder={t("settings.aiCustomPlaceholder")}
              onChange={(e) => {
                setAiTestStatus(null);
                onUpdateSettings((s) => ({
                  ...s,
                  aiCustomCommand: e.target.value,
                }));
              }}
            />
          </div>
        ) : (
          settings.aiProvider !== "off" && (
            <div className="setting-group">
              <label>{t("settings.aiModelLabel")}</label>
              <input
                type="text"
                className="setting-input"
                value={settings.aiModel}
                placeholder={
                  settings.aiProvider === "ollama"
                    ? "qwen2.5-coder:3b"
                    : settings.aiProvider === "opencode"
                      ? t("settings.aiModelOpencode")
                      : settings.aiProvider === "claude"
                        ? t("settings.aiModelClaude")
                        : t("settings.aiModelDefault")
                }
                onChange={(e) =>
                  onUpdateSettings((s) => ({ ...s, aiModel: e.target.value }))
                }
              />
            </div>
          )
        )}
        <label className="check-row">
          <input
            type="checkbox"
            checked={settings.showTerminalAiLauncher}
            onChange={(e) =>
              onUpdateSettings((s) => ({
                ...s,
                showTerminalAiLauncher: e.target.checked,
              }))
            }
          />
          <span>{t("settings.aiTerminalLauncher")}</span>
        </label>
        <div className="drawer-item">
          <div className="item-sub">
            {detectedNames.length > 0
              ? t("settings.aiDetected", { list: detectedNames.join(", ") })
              : t("settings.aiNoneDetected")}
          </div>
          <div className="item-sub">{t("settings.aiShortcuts")}</div>
        </div>
        {aiTestStatus && (
          <div className={`ai-test-banner ${aiTestStatus.ok ? "ok" : "err"}`}>
            {aiTestStatus.msg}
          </div>
        )}
        <div className="ai-settings-actions">
          <button
            className="mini-action-btn"
            disabled={aiTesting || settings.aiProvider === "off"}
            onClick={handleTestAiCli}
          >
            {aiTesting ? t("settings.aiTesting") : t("settings.aiTestBtn")}
          </button>
          <button
            className="mini-action-btn"
            onClick={() => {
              setAiTestStatus(null);
              onRefreshAiClis();
            }}
          >
            {t("settings.aiRedetectBtn")}
          </button>
        </div>
      </div>

      <div className="drawer-section">
        <div className="section-head">{t("settings.envSection")}</div>
        <div className="drawer-item">
          <div className="item-name">
            {worker.env_label ?? "Base"} · Python {worker.python_version ?? "..."}
          </div>
          <div className="item-sub">
            {workspaceDir
              ? t("settings.envFolder", {
                  name: workspaceDir.split("/").pop() ?? workspaceDir,
                })
              : t("settings.envInMemory")}
          </div>
        </div>
        <div className="setting-group">
          <label>{t("settings.envPyForFolder")}</label>
          <select
            value={envPyVersion}
            onChange={(e) =>
              onChangeEnvPyVersion(e.target.value as PythonVersionOption)
            }
          >
            <option value="3.11">Python 3.11</option>
            <option value="3.12">Python 3.12</option>
            <option value="3.13">Python 3.13</option>
            <option value="3.14">Python 3.14</option>
          </select>
        </div>
        <button
          className="pkg-install-btn"
          disabled={!workspaceDir || envBusy}
          onClick={() => onInitProjectEnv(envPyVersion)}
        >
          {envBusy
            ? t("settings.envCreating")
            : t("settings.envCreateBtn", { ver: envPyVersion })}
        </button>
        {worker.env_label && worker.env_label !== "Base" && (
          <button
            className="mini-action-btn"
            disabled={envBusy}
            onClick={onUseBaseEnv}
          >
            {t("settings.envBackToBase")}
          </button>
        )}
      </div>
    </div>
  );
}
