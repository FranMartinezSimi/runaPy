import { useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Play,
  SkipForward,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { useI18n } from "../../lib/i18nContext";
import type {
  CellModel,
  DebugAction,
  DebugEvalResult,
  DebugPausedState,
} from "../../types";

interface DebugDrawerProps {
  cells: CellModel[];
  paused: DebugPausedState | null;
  evalResult: DebugEvalResult | null;
  breakpointsByCell: Record<string, number[]>;
  onCommand: (action: DebugAction, expr?: string) => Promise<DebugEvalResult>;
  onToggleBreakpoint: (cellId: string, line: number) => void;
  onClearAllBreakpoints: () => void;
  onSelectCell: (cellId: string) => void;
}

export function DebugDrawer({
  cells,
  paused,
  evalResult,
  breakpointsByCell,
  onCommand,
  onToggleBreakpoint,
  onClearAllBreakpoints,
  onSelectCell,
}: DebugDrawerProps) {
  const { t } = useI18n();
  const [expr, setExpr] = useState("");

  const cellIndexLabel = (cellId: string) => {
    const idx = cells.findIndex((c) => c.id === cellId);
    return idx >= 0 ? `[${String(idx + 1).padStart(2, "0")}]` : `[${cellId}]`;
  };

  const allBreakpoints = Object.entries(breakpointsByCell).flatMap(
    ([cellId, lines]) => lines.map((line) => ({ cellId, line }))
  );

  const handleEval = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expr.trim()) return;
    void onCommand("evaluate", expr);
  };

  return (
    <div className="drawer-body debug-drawer-body">
      <div className="drawer-head-row">
        <div className="drawer-title">{t("debug.drawerTitle")}</div>
        {paused && <span className="debug-status-pill">{t("debug.paused")}</span>}
      </div>
        {paused ? (
          <>
            <div className="debug-drawer-controls">
              <button
                className="btn primary"
                title={t("debug.continue")}
                onClick={() => void onCommand("continue")}
              >
                <Play size={12} />
              </button>
              <button
                className="btn"
                title={t("debug.stepOver")}
                onClick={() => void onCommand("next")}
              >
                <SkipForward size={12} />
              </button>
              <button
                className="btn"
                title={t("debug.stepInto")}
                onClick={() => void onCommand("stepIn")}
              >
                <ArrowDownToLine size={12} />
              </button>
              <button
                className="btn"
                title={t("debug.stepOut")}
                onClick={() => void onCommand("stepOut")}
              >
                <ArrowUpFromLine size={12} />
              </button>
              <button
                className="btn danger"
                title={t("debug.stop")}
                onClick={() => void onCommand("stop")}
              >
                <Square size={12} />
              </button>
            </div>

            <div className="debug-section">
              <div className="debug-pane-title">{t("debug.locals")}</div>
              {paused.locals.length === 0 ? (
                <div className="debug-empty">{t("debug.noLocals")}</div>
              ) : (
                <div className="debug-locals-list">
                  {paused.locals.map((v) => (
                    <div
                      key={v.name}
                      className="debug-local-row"
                      title={`${v.name} (${v.dtype}) = ${v.value}`}
                    >
                      <span className="debug-var-name">{v.name}</span>
                      <span className="debug-var-type">{v.dtype}</span>
                      <span className="debug-var-val">{v.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="debug-section">
              <div className="debug-pane-title">{t("debug.watch")}</div>
              <form className="debug-eval-form" onSubmit={handleEval}>
                <input
                  className="debug-eval-input"
                  type="text"
                  value={expr}
                  onChange={(e) => setExpr(e.target.value)}
                  placeholder={t("debug.evalPlaceholder")}
                />
                <button className="btn" type="submit">
                  {t("debug.evalBtn")}
                </button>
              </form>
              {evalResult && (
                <div
                  className={`debug-eval-out ${evalResult.ok ? "ok" : "err"}`}
                >
                  {evalResult.ok
                    ? `${evalResult.dtype}: ${evalResult.value}`
                    : `${evalResult.error_type}: ${evalResult.error_msg}`}
                </div>
              )}
            </div>

            <div className="debug-section">
              <div className="debug-pane-title">{t("debug.callStack")}</div>
              <div className="debug-stack-list">
                {paused.stackFrames.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="debug-stack-row is-clickable"
                    onClick={() => {
                      if (f.cell_id) onSelectCell(f.cell_id);
                    }}
                  >
                    <span className="debug-frame-fn">{f.name}</span>
                    <span className="debug-frame-loc">
                      {f.cell_id
                        ? cellIndexLabel(f.cell_id)
                        : f.file.split(/[\\/]/).pop()}
                      :{f.line}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="debug-idle-hint">{t("debug.idleHint")}</div>
        )}

        <div className="debug-section">
          <div className="debug-section-head">
            <span className="debug-pane-title">
              {t("debug.breakpoints")} ({allBreakpoints.length})
            </span>
            {allBreakpoints.length > 0 && (
              <button
                className="icon-mini"
                title={t("debug.clearAllBreakpoints")}
                onClick={onClearAllBreakpoints}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
          {allBreakpoints.length === 0 ? (
            <div className="empty-hint">{t("debug.noBreakpoints")}</div>
          ) : (
            <div className="debug-bp-list">
              {allBreakpoints.map(({ cellId, line }) => (
                <div key={`${cellId}:${line}`} className="debug-bp-row">
                  <button
                    type="button"
                    className="debug-bp-jump"
                    onClick={() => onSelectCell(cellId)}
                  >
                    <span className="cm-bp-dot">●</span>
                    <span>
                      {cellIndexLabel(cellId)} : {t("debug.lineLabel", { line })}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="icon-mini"
                    title={t("debug.removeBreakpoint")}
                    onClick={() => onToggleBreakpoint(cellId, line)}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
  );
}
