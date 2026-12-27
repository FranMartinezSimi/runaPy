import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  Copy,
  Paperclip,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CodeCellEditor } from "./CodeCellEditor";
import { MarkdownView } from "./MarkdownView";
import { buildPriorCellsContext } from "../lib/ghostText";
import { useI18n } from "../lib/i18nContext";
import { extractMissingPackage } from "../lib/pypi";
import { collectPriorNotebookSymbols } from "../lib/pythonSymbols";
import type {
  AppSettings,
  CellModel,
  CellType,
  DebugPausedState,
  ViewLayout,
} from "../types";

interface CellsColumnProps {
  cells: CellModel[];
  activeId: string;
  viewLayout: ViewLayout;
  splitPct: number;
  sqlSchema: Record<string, string[]>;
  workspaceFileNames: string[];
  settings: AppSettings;
  aiEnabled: boolean;
  pkgBusy: string | null;
  onSelectCell: (cellId: string) => void;
  onFocusCell: (cellId: string) => void;
  onEditMarkdown: (cellId: string, editing: boolean) => void;
  onUpdateCellContent: (cellId: string, content: string) => void;
  onUpdateOutVar: (cellId: string, outVar: string) => void;
  onToggleConsole: (cellId: string) => void;
  onToggleStats: (cellId: string) => void;
  onRunCell: (cellId: string, advanceAfter?: boolean) => void;
  onDebugCell?: (cellId: string) => void;
  onCycleCellType: (cellId: string) => void;
  onMoveCell: (cellId: string, dir: -1 | 1) => void;
  onDuplicateCell: (cellId: string) => void;
  onDeleteCell: (cellId: string) => void;
  onAddCell: (cellType: CellType, insertAt?: number) => void;
  onQuickInstall: (cellId: string, pkgName: string) => void;
  onInsertFilePath: (cellId: string) => void;
  breakpointsByCell?: Record<string, number[]>;
  debugPaused?: DebugPausedState | null;
  onToggleBreakpoint?: (cellId: string, line: number) => void;
}

export function CellsColumn({
  cells,
  activeId,
  viewLayout,
  splitPct,
  sqlSchema,
  workspaceFileNames,
  settings,
  aiEnabled,
  pkgBusy,
  onSelectCell,
  onFocusCell,
  onEditMarkdown,
  onUpdateCellContent,
  onUpdateOutVar,
  onToggleConsole,
  onToggleStats,
  onRunCell,
  onDebugCell,
  onCycleCellType,
  onMoveCell,
  onDuplicateCell,
  onDeleteCell,
  onAddCell,
  onQuickInstall,
  onInsertFilePath,
  breakpointsByCell = {},
  debugPaused = null,
  onToggleBreakpoint,
}: CellsColumnProps) {
  const { t } = useI18n();
  const [aiPromptSignals, setAiPromptSignals] = useState<Record<string, number>>(
    {}
  );

  const triggerCellAiPrompt = (cellId: string) => {
    onFocusCell(cellId);
    setAiPromptSignals((prev) => ({
      ...prev,
      [cellId]: (prev[cellId] ?? 0) + 1,
    }));
  };

  return (
    <main
      className="cells-col"
      style={
        viewLayout === "both"
          ? { width: `${splitPct}%`, flex: "none" }
          : { width: "100%", flex: 1 }
      }
    >
      <div className="col-header">
        <span>{t("cells.header")}</span>
        <span className="col-hint">
          {t("cells.hint", { count: cells.length })}
        </span>
      </div>

      <div className="cells-list">
        {cells.map((cell, i) => {
          const num = String(i + 1).padStart(2, "0");
          const isActive = activeId === cell.id;

          if (cell.cell_type === "md" && !cell.editingMd) {
            return (
              <div key={cell.id} id={`cell-${cell.id}`} className="cell-wrap">
                <div
                  className="md-rendered"
                  onClick={() => {
                    onFocusCell(cell.id);
                    onEditMarkdown(cell.id, true);
                  }}
                >
                  <span className="cell-num">{num}</span>
                  <div className="md-rendered-body">
                    {cell.content.trim() ? (
                      <MarkdownView
                        content={cell.content}
                        className="md-compact"
                      />
                    ) : (
                      <span className="empty-hint">{t("cells.emptyMd")}</span>
                    )}
                  </div>
                  <button
                    className="cell-mini-btn danger"
                    title={t("cells.deleteCell")}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCell(cell.id);
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div key={cell.id} id={`cell-${cell.id}`} className="cell-wrap">
              <div
                className={`cell-card ${isActive ? "active" : ""} ${
                  cell.status === "error" ? "error" : ""
                }`}
                onClick={() => onSelectCell(cell.id)}
              >
                <div className="cell-head">
                  <div className="cell-head-left">
                    <span className={`cell-num ${isActive ? "active" : ""}`}>
                      {num}
                    </span>
                    <button
                      className={`type-badge type-${cell.cell_type}`}
                      title={t("cells.cycleType")}
                      onClick={(e) => {
                        e.stopPropagation();
                        onCycleCellType(cell.id);
                      }}
                    >
                      {cell.cell_type.toUpperCase()}
                    </button>
                    {cell.cell_type === "sql" && (
                      <input
                        className="out-var-input"
                        value={cell.out_var ?? ""}
                        onChange={(e) => onUpdateOutVar(cell.id, e.target.value)}
                        placeholder={t("cells.outVarPlaceholder")}
                      />
                    )}
                  </div>
                  <div className="cell-head-right">
                    {cell.status === "running" && (
                      <span className="status-running">{t("cells.running")}</span>
                    )}
                    {cell.status === "fresh" && cell.result && (
                      <span className="status-ok">
                        ✓ {cell.result.duration_ms} ms
                      </span>
                    )}
                    {cell.status === "stale" && (
                      <span className="status-stale">⚠ {t("cells.stale")}</span>
                    )}
                    {cell.status === "error" && (
                      <span className="status-err">✕ {t("cells.error")}</span>
                    )}

                    <div className="cell-crud">
                      {aiEnabled && cell.cell_type !== "md" && (
                        <button
                          className="cell-mini-btn ai-spark-btn"
                          title={t("cells.aiSparkTitle")}
                          onClick={(e) => {
                            e.stopPropagation();
                            triggerCellAiPrompt(cell.id);
                          }}
                        >
                          <Sparkles size={11} />
                        </button>
                      )}
                      {cell.cell_type !== "md" && (
                        <button
                          className="cell-mini-btn"
                          title={t("cells.insertPathTitle")}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInsertFilePath(cell.id);
                          }}
                        >
                          <Paperclip size={11} />
                        </button>
                      )}
                      <button
                        className="cell-mini-btn"
                        title={t("cells.moveUp")}
                        disabled={i === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveCell(cell.id, -1);
                        }}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        className="cell-mini-btn"
                        title={t("cells.moveDown")}
                        disabled={i === cells.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveCell(cell.id, 1);
                        }}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        className="cell-mini-btn"
                        title={t("cells.duplicate")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateCell(cell.id);
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        className="cell-mini-btn danger"
                        title={t("cells.deleteCell")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCell(cell.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>

                    {cell.cell_type === "md" ? (
                      <button
                        className="run-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditMarkdown(cell.id, false);
                        }}
                      >
                        OK
                      </button>
                    ) : (
                      <>
                        {cell.cell_type === "py" && onDebugCell && (
                          <button
                            className={`run-btn debug-run-btn ${(breakpointsByCell[cell.id]?.length ?? 0) > 0 ? "has-bp" : ""}`}
                            title={t("cells.debugCell")}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDebugCell(cell.id);
                            }}
                          >
                            <Bug size={11} />
                          </button>
                        )}
                        <button
                          className={`run-btn ${cell.status === "stale" ? "stale" : ""}`}
                          title={t("cells.runCell")}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRunCell(cell.id);
                          }}
                        >
                          <Play size={11} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {cell.cell_type === "md" && (
                  <div className="md-toolbar">
                    {[
                      ["H1", "# "],
                      ["H2", "## "],
                      ["B", t("cells.mdBold")],
                      ["I", t("cells.mdItalic")],
                      [t("cells.mdList"), "\n- "],
                      [t("cells.mdCode"), t("cells.mdCodeSnippet")],
                      ["LaTeX $$", "\n$$\n\\sum_{i=1}^{n} x_i\n$$\n"],
                    ].map(([lbl, snippet]) => (
                      <button
                        key={lbl}
                        className="md-tool-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateCellContent(
                            cell.id,
                            cell.content
                              ? `${cell.content}${snippet}`
                              : snippet.trimStart()
                          );
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                )}

                <CodeCellEditor
                  value={cell.content}
                  cellType={cell.cell_type}
                  sqlSchema={sqlSchema}
                  workspaceFiles={workspaceFileNames}
                  knownSymbols={
                    cell.cell_type === "py"
                      ? collectPriorNotebookSymbols(cells, i)
                      : undefined
                  }
                  priorCellsContext={
                    aiEnabled && cell.cell_type !== "md"
                      ? buildPriorCellsContext(cells, i)
                      : ""
                  }
                  aiEnabled={aiEnabled}
                  aiProvider={settings.aiProvider}
                  aiModel={settings.aiModel}
                  aiCustomCommand={settings.aiCustomCommand}
                  aiPromptSignal={aiPromptSignals[cell.id] ?? 0}
                  showLineNumbers={settings.showLineNumbers}
                  wordWrap={settings.wordWrap}
                  lintStrict={settings.lintStrict}
                  syntaxTheme={settings.syntaxTheme}
                  uiTheme={settings.theme}
                  breakpoints={breakpointsByCell[cell.id] ?? []}
                  pausedLine={
                    debugPaused && debugPaused.cell_id === cell.id
                      ? debugPaused.line
                      : null
                  }
                  onToggleBreakpoint={
                    onToggleBreakpoint
                      ? (ln) => onToggleBreakpoint(cell.id, ln)
                      : undefined
                  }
                  onChange={(next) => onUpdateCellContent(cell.id, next)}
                  onRun={() => onRunCell(cell.id)}
                  onRunAndAdvance={() => onRunCell(cell.id, true)}
                  onFocus={() => onFocusCell(cell.id)}
                />

                {cell.cell_type !== "md" && (
                  <div
                    className={`cell-console-strip ${
                      cell.status === "error" ? "is-error" : ""
                    }`}
                  >
                    <button
                      className="strip-toggle"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleConsole(cell.id);
                      }}
                    >
                      <span>
                        {cell.status === "error"
                          ? `${cell.consoleExpanded ? "▾" : "▸"} ${t("cells.error")} · ${cell.result?.error_type}: ${cell.result?.error_msg}`
                          : cell.result?.stdout
                            ? `${cell.consoleExpanded ? "▾" : "▸"} ${t("cells.console")} · ${cell.result.stdout.trim().split("\n")[0]}`
                            : `${cell.consoleExpanded ? "▾" : "▸"} ${t("cells.consoleOk")}`}
                      </span>
                      <span className="strip-action">
                        {cell.consoleExpanded ? t("cells.hide") : t("cells.show")}
                      </span>
                    </button>
                    {cell.consoleExpanded && (
                      <div className="strip-detail-wrap">
                        {(() => {
                          const missingPkg = extractMissingPackage(
                            cell.result,
                            workspaceFileNames
                          );
                          if (!missingPkg) return null;
                          return (
                            <div className="quick-install-row">
                              <span>
                                {t("cells.missingPkg")}{" "}
                                <code>{missingPkg}</code>
                              </span>
                              <button
                                className="quick-install-btn"
                                disabled={!!pkgBusy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onQuickInstall(cell.id, missingPkg);
                                }}
                              >
                                {pkgBusy === missingPkg
                                  ? t("cells.installingPkg", { pkg: missingPkg })
                                  : t("cells.installAndRerun", {
                                      pkg: missingPkg,
                                    })}
                              </button>
                            </div>
                          );
                        })()}
                        <pre className="strip-body">
                          {cell.result?.traceback ||
                            cell.result?.stdout ||
                            t("cells.noConsoleOut")}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                {cell.cell_type !== "md" &&
                  cell.result?.ok &&
                  cell.result.kind === "table" &&
                  cell.result.numeric_stats &&
                  cell.result.numeric_stats.length > 0 && (
                    <div className="cell-stats-strip">
                      <button
                        className="strip-toggle"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleStats(cell.id);
                        }}
                      >
                        <span>
                          {cell.statsExpanded ? "▾" : "▸"}{" "}
                          {t("cells.statsHeader", {
                            count: cell.result.numeric_stats.length,
                          })}
                        </span>
                        <span className="strip-action">
                          {cell.statsExpanded ? t("cells.hide") : t("cells.show")}
                        </span>
                      </button>
                      {cell.statsExpanded && (
                        <div className="stats-mini-wrap">
                          <table className="stats-mini-table">
                            <thead>
                              <tr>
                                <th>{t("cells.statsCol")}</th>
                                <th>{t("cells.statsMean")}</th>
                                <th>{t("cells.statsMin")}</th>
                                <th>{t("cells.statsMax")}</th>
                                <th>{t("cells.statsStd")}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {cell.result.numeric_stats.map((st) => (
                                <tr key={st.name}>
                                  <td className="stat-col-name">{st.name}</td>
                                  <td>{st.mean ?? "—"}</td>
                                  <td>{st.min ?? "—"}</td>
                                  <td>{st.max ?? "—"}</td>
                                  <td>{st.std ?? "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
              </div>

              <div className="insert-between">
                <button onClick={() => onAddCell("py", i + 1)}>
                  <Plus size={10} /> Python
                </button>
                <button onClick={() => onAddCell("sql", i + 1)}>
                  <Plus size={10} /> SQL
                </button>
                <button onClick={() => onAddCell("md", i + 1)}>
                  <Plus size={10} /> MD
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
