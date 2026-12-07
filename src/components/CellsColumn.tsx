import { ArrowDown, ArrowUp, Copy, Paperclip, Play, Plus, Trash2 } from "lucide-react";
import { CodeCellEditor } from "./CodeCellEditor";
import { MarkdownView } from "./MarkdownView";
import { extractMissingPackage } from "../lib/pypi";
import type { AppSettings, CellModel, CellType, ViewLayout } from "../types";

interface CellsColumnProps {
  cells: CellModel[];
  activeId: string;
  viewLayout: ViewLayout;
  splitPct: number;
  sqlSchema: Record<string, string[]>;
  workspaceFileNames: string[];
  settings: AppSettings;
  pkgBusy: string | null;
  onSelectCell: (cellId: string) => void;
  onFocusCell: (cellId: string) => void;
  onEditMarkdown: (cellId: string, editing: boolean) => void;
  onUpdateCellContent: (cellId: string, content: string) => void;
  onUpdateOutVar: (cellId: string, outVar: string) => void;
  onToggleConsole: (cellId: string) => void;
  onToggleStats: (cellId: string) => void;
  onRunCell: (cellId: string, advanceAfter?: boolean) => void;
  onCycleCellType: (cellId: string) => void;
  onMoveCell: (cellId: string, dir: -1 | 1) => void;
  onDuplicateCell: (cellId: string) => void;
  onDeleteCell: (cellId: string) => void;
  onAddCell: (cellType: CellType, insertAt?: number) => void;
  onQuickInstall: (cellId: string, pkgName: string) => void;
  onInsertFilePath: (cellId: string) => void;
}

export function CellsColumn({
  cells,
  activeId,
  viewLayout,
  splitPct,
  sqlSchema,
  workspaceFileNames,
  settings,
  pkgBusy,
  onSelectCell,
  onFocusCell,
  onEditMarkdown,
  onUpdateCellContent,
  onUpdateOutVar,
  onToggleConsole,
  onToggleStats,
  onRunCell,
  onCycleCellType,
  onMoveCell,
  onDuplicateCell,
  onDeleteCell,
  onAddCell,
  onQuickInstall,
  onInsertFilePath,
}: CellsColumnProps) {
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
        <span>CELDAS DEL DOCUMENTO</span>
        <span className="col-hint">
          {cells.length} celdas · Shift+Enter corre y avanza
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
                      <span className="empty-hint">
                        (Markdown vacío — clic para editar)
                      </span>
                    )}
                  </div>
                  <button
                    className="cell-mini-btn danger"
                    title="Eliminar celda"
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
                      title="Clic para cambiar tipo (PY / SQL / MD)"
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
                        placeholder="→ variable"
                      />
                    )}
                  </div>
                  <div className="cell-head-right">
                    {cell.status === "running" && (
                      <span className="status-running">Corriendo...</span>
                    )}
                    {cell.status === "fresh" && cell.result && (
                      <span className="status-ok">
                        ✓ {cell.result.duration_ms} ms
                      </span>
                    )}
                    {cell.status === "stale" && (
                      <span className="status-stale">⚠ Stale</span>
                    )}
                    {cell.status === "error" && (
                      <span className="status-err">✕ Error</span>
                    )}

                    <div className="cell-crud">
                      {cell.cell_type !== "md" && (
                        <button
                          className="cell-mini-btn"
                          title="Insertar ruta relativa de archivo..."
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
                        title="Subir celda"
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
                        title="Bajar celda"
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
                        title="Duplicar celda"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateCell(cell.id);
                        }}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        className="cell-mini-btn danger"
                        title="Eliminar celda"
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
                      <button
                        className={`run-btn ${cell.status === "stale" ? "stale" : ""}`}
                        title="Ejecutar celda (Cmd+Enter)"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRunCell(cell.id);
                        }}
                      >
                        <Play size={11} />
                      </button>
                    )}
                  </div>
                </div>

                {cell.cell_type === "md" && (
                  <div className="md-toolbar">
                    {[
                      ["H1", "# "],
                      ["H2", "## "],
                      ["B", "**texto**"],
                      ["I", "*texto*"],
                      ["Lista", "\n- "],
                      ["Código", "`código`"],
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
                  showLineNumbers={settings.showLineNumbers}
                  wordWrap={settings.wordWrap}
                  lintStrict={settings.lintStrict}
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
                          ? `${cell.consoleExpanded ? "▾" : "▸"} Error · ${cell.result?.error_type}: ${cell.result?.error_msg}`
                          : cell.result?.stdout
                            ? `${cell.consoleExpanded ? "▾" : "▸"} Consola · ${cell.result.stdout.trim().split("\n")[0]}`
                            : `${cell.consoleExpanded ? "▾" : "▸"} Consola · OK (0 errores)`}
                      </span>
                      <span className="strip-action">
                        {cell.consoleExpanded ? "Ocultar" : "Ver"}
                      </span>
                    </button>
                    {cell.consoleExpanded && (
                      <div className="strip-detail-wrap">
                        {(() => {
                          const missingPkg = extractMissingPackage(cell.result);
                          if (!missingPkg) return null;
                          return (
                            <div className="quick-install-row">
                              <span>
                                Falta el paquete <code>{missingPkg}</code>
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
                                  ? `Instalando ${missingPkg}...`
                                  : `+ Instalar ${missingPkg} y re-ejecutar`}
                              </button>
                            </div>
                          );
                        })()}
                        <pre className="strip-body">
                          {cell.result?.traceback ||
                            cell.result?.stdout ||
                            "(Sin salida de consola)"}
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
                          {cell.statsExpanded ? "▾" : "▸"} Resumen datos (
                          {cell.result.numeric_stats.length} cols numéricas ·
                          mean / min / max)
                        </span>
                        <span className="strip-action">
                          {cell.statsExpanded ? "Ocultar" : "Ver"}
                        </span>
                      </button>
                      {cell.statsExpanded && (
                        <div className="stats-mini-wrap">
                          <table className="stats-mini-table">
                            <thead>
                              <tr>
                                <th>Columna</th>
                                <th>Promedio</th>
                                <th>Mín</th>
                                <th>Máx</th>
                                <th>Desv.</th>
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

      <div className="add-bar">
        <button className="add-btn py" onClick={() => onAddCell("py")}>
          + Python
        </button>
        <button className="add-btn sql" onClick={() => onAddCell("sql")}>
          + SQL
        </button>
        <button className="add-btn md" onClick={() => onAddCell("md")}>
          + Markdown
        </button>
      </div>
    </main>
  );
}
