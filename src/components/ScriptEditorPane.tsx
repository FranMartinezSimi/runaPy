import { Bug, Play, Wand2 } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { CodeCellEditor } from "./CodeCellEditor";
import { useI18n } from "../lib/i18nContext";
import type {
  AppSettings,
  CellType,
  DebugPausedState,
  ExecutionResult,
} from "../types";

interface ScriptEditorPaneProps {
  docPath: string | null;
  rawText: string;
  settings: AppSettings;
  aiEnabled: boolean;
  sqlSchema: Record<string, string[]>;
  workspaceFileNames: string[];
  breakpoints: number[];
  debugPaused: DebugPausedState | null;
  scriptResult: ExecutionResult | null;
  isRunning: boolean;
  onChangeText: (next: string) => void;
  onRunScript: (debugMode?: boolean) => void;
  onToggleBreakpoint: (line: number) => void;
}

function inferEditorKind(docPath: string | null): CellType {
  if (!docPath) return "py";
  const lower = docPath.toLowerCase();
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";
  return "py";
}

function inferBadge(docPath: string | null): string {
  if (!docPath) return "PYTHON";
  const ext = docPath.split(".").pop()?.toUpperCase();
  if (!ext || ext === "PY") return "PYTHON";
  return ext;
}

export function ScriptEditorPane({
  docPath,
  rawText,
  settings,
  aiEnabled,
  sqlSchema,
  workspaceFileNames,
  breakpoints,
  debugPaused,
  scriptResult,
  isRunning,
  onChangeText,
  onRunScript,
  onToggleBreakpoint,
}: ScriptEditorPaneProps) {
  const { t } = useI18n();
  const editorKind = inferEditorKind(docPath);
  const badge = inferBadge(docPath);
  const canExecute = editorKind === "py" || editorKind === "sql";

  const handleFormat = async () => {
    if (editorKind !== "py") return;
    try {
      const res = await invoke<{ ok?: boolean; code?: string }>("format_python", {
        code: rawText,
      });
      if (res?.ok && typeof res.code === "string" && res.code !== rawText) {
        onChangeText(res.code);
      }
    } catch {
      // ignore
    }
  };

  const pausedLine =
    debugPaused && debugPaused.cell_id === "__script__"
      ? debugPaused.line
      : null;

  return (
    <div className="script-pane">
      <div className="script-pane-header">
        <div className="script-pane-meta">
          <span className="script-lang-badge">{badge}</span>
          <span className="script-file-path">
            {docPath ? docPath.split(/[\\/]/).pop() : "untitled.py"}
          </span>
          {scriptResult && (
            <span
              className={
                scriptResult.ok ? "status-ok" : "status-err"
              }
            >
              {scriptResult.ok
                ? `✓ ${scriptResult.duration_ms} ms`
                : `✕ ${scriptResult.error_type ?? "Error"}`}
            </span>
          )}
        </div>
        <div className="script-pane-actions">
          {editorKind === "py" && (
            <button
              className="btn"
              onClick={() => void handleFormat()}
              title="Format with Ruff (Shift+Alt+F)"
            >
              <Wand2 size={11} /> {t("script.format")}
            </button>
          )}
          {editorKind === "py" && (
            <button
              className="btn"
              disabled={isRunning}
              onClick={() => onRunScript(true)}
              title={t("cells.debugCell")}
            >
              <Bug size={11} /> {t("script.debugFile")}
            </button>
          )}
          {canExecute && (
            <button
              className="btn primary"
              disabled={isRunning}
              onClick={() => onRunScript(false)}
              title={t("script.runFile")}
            >
              <Play size={11} /> {t("script.runFile")}
            </button>
          )}
        </div>
      </div>

      <div className="script-editor-scroll">
        <CodeCellEditor
          value={rawText}
          cellType={editorKind}
          sqlSchema={sqlSchema}
          workspaceFiles={workspaceFileNames}
          aiEnabled={aiEnabled}
          aiProvider={settings.aiProvider}
          aiModel={settings.aiModel}
          aiCustomCommand={settings.aiCustomCommand}
          showLineNumbers={settings.showLineNumbers}
          wordWrap={settings.wordWrap}
          lintStrict={settings.lintStrict}
          syntaxTheme={settings.syntaxTheme}
          uiTheme={settings.theme}
          breakpoints={editorKind === "py" ? breakpoints : []}
          pausedLine={pausedLine}
          onToggleBreakpoint={editorKind === "py" ? onToggleBreakpoint : undefined}
          onChange={onChangeText}
          onRun={() => {
            if (canExecute) onRunScript(false);
          }}
          onFocus={() => {}}
        />
      </div>

      {scriptResult && (
        <div className="script-output-dock">
          <div className="script-output-head">
            <span>{t("script.outputTitle")}</span>
            <span className={scriptResult.ok ? "status-ok" : "status-err"}>
              {scriptResult.ok
                ? `✓ ${scriptResult.duration_ms} ms`
                : `${scriptResult.error_type}: ${scriptResult.error_msg}`}
            </span>
          </div>
          <pre className="script-output-body">
            {scriptResult.stdout ||
              scriptResult.stderr ||
              scriptResult.traceback ||
              scriptResult.value_repr ||
              t("cells.noConsoleOut")}
          </pre>
        </div>
      )}
    </div>
  );
}
