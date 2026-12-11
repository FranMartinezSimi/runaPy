import { useState } from "react";
import { RotateCcw, Square } from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { PythonVersionOption, WorkerStatus } from "../types";

interface StatusBarProps {
  hasCells: boolean;
  isRunningAny: boolean;
  staleCount: number;
  sampleMode: boolean;
  sampleLimit: number;
  worker: WorkerStatus;
  runElapsedSec: number;
  peakRssMb: number;
  metricsHistory: { rss: number; cpu: number }[];
  switchingPy: string | null;
  onCancelExecution: () => void;
  onRunStaleCells: () => void;
  onToggleSampleMode: () => void;
  onResetWorkerMemory: () => Promise<void>;
  onForceKillWorker: () => Promise<void>;
  onSwitchPythonVersion: (ver: PythonVersionOption) => void;
  onRestartWorker: () => void;
}

export function StatusBar({
  hasCells,
  isRunningAny,
  staleCount,
  sampleMode,
  sampleLimit,
  worker,
  runElapsedSec,
  peakRssMb,
  metricsHistory,
  switchingPy,
  onCancelExecution,
  onRunStaleCells,
  onToggleSampleMode,
  onResetWorkerMemory,
  onForceKillWorker,
  onSwitchPythonVersion,
  onRestartWorker,
}: StatusBarProps) {
  const { t } = useI18n();
  const [showMonitor, setShowMonitor] = useState(false);
  const [showPyPicker, setShowPyPicker] = useState(false);

  return (
    <footer className="statusbar">
      <div className="statusbar-left">
        {hasCells && (
          <>
            {isRunningAny ? (
              <button className="sb-btn sb-danger" onClick={onCancelExecution}>
                <Square size={10} /> {t("status.stop")}
              </button>
            ) : staleCount > 0 ? (
              <button className="sb-btn sb-stale" onClick={onRunStaleCells}>
                ⚡ {t("status.runStale", { count: staleCount })}
              </button>
            ) : (
              <span className="sb-text sb-ok">● {t("status.synced")}</span>
            )}
            <span className="sb-sep">|</span>
            <button
              className={`sb-btn ${sampleMode ? "sb-stale" : ""}`}
              title={
                sampleMode
                  ? t("status.sampleTitleOn", {
                      limit: sampleLimit.toLocaleString(),
                    })
                  : t("status.sampleTitleOff")
              }
              onClick={onToggleSampleMode}
            >
              {sampleMode
                ? t("status.sampleShort", {
                    k: (sampleLimit / 1000).toFixed(0),
                  })
                : t("status.datasetFull")}
            </button>
          </>
        )}
      </div>

      <div className="statusbar-right">
        <div className="popover-anchor">
          <button
            className={`sb-btn ${isRunningAny ? "sb-stale" : ""}`}
            title={t("status.monitorTitle")}
            onClick={() => {
              setShowMonitor((v) => !v);
              setShowPyPicker(false);
            }}
          >
            {worker.running
              ? isRunningAny
                ? `CPU ${(worker.cpu_pct ?? 0).toFixed(0)}% · ${Math.round(worker.rss_mb)} MB · ${runElapsedSec.toFixed(1)}s`
                : `${Math.round(worker.rss_mb)} MB RAM · ${(worker.cpu_pct ?? 0).toFixed(0)}% CPU`
              : t("status.startingWorker")}
          </button>
          {showMonitor && (
            <div className="topbar-popover statusbar-popover">
              <div className="popover-title">{t("status.monitorHeader")}</div>
              <div className="metrics-grid">
                <div>
                  <span className="m-lbl">{t("status.currentCpu")}</span>
                  <strong>{(worker.cpu_pct ?? 0).toFixed(1)}%</strong>
                </div>
                <div>
                  <span className="m-lbl">{t("status.currentRam")}</span>
                  <strong>{worker.rss_mb} MB</strong>
                </div>
                <div>
                  <span className="m-lbl">{t("status.peakRam")}</span>
                  <strong>{peakRssMb.toFixed(1)} MB</strong>
                </div>
              </div>
              {metricsHistory.length > 1 && (
                <div className="spark-box">
                  <span className="m-lbl">
                    {t("status.ramHistory", { count: metricsHistory.length })}
                  </span>
                  <svg viewBox="0 0 220 44" className="spark-svg">
                    <polyline
                      fill="none"
                      stroke="#14B8A6"
                      strokeWidth="2"
                      points={metricsHistory
                        .map((pt, i) => {
                          const maxR = Math.max(
                            100,
                            ...metricsHistory.map((m) => m.rss)
                          );
                          const x =
                            (i / Math.max(1, metricsHistory.length - 1)) * 220;
                          const y = 40 - (pt.rss / maxR) * 34;
                          return `${x.toFixed(1)},${y.toFixed(1)}`;
                        })
                        .join(" ")}
                    />
                  </svg>
                </div>
              )}
              <div className="popover-actions">
                <button className="mini-action-btn" onClick={onResetWorkerMemory}>
                  {t("status.freeRam")}
                </button>
                <button
                  className="mini-action-btn danger-btn"
                  onClick={async () => {
                    await onForceKillWorker();
                    setShowMonitor(false);
                  }}
                >
                  {t("status.forceKill")}
                </button>
              </div>
            </div>
          )}
        </div>

        <span className="sb-sep">|</span>

        <div className="popover-anchor">
          <button
            className="sb-btn"
            title={t("status.pyPickerTitle", {
              ver: worker.python_version ?? "...",
              env: worker.env_label ?? "Base",
            })}
            disabled={!!switchingPy}
            onClick={() => {
              setShowPyPicker((v) => !v);
              setShowMonitor(false);
            }}
          >
            {switchingPy
              ? t("status.switchingPy", { ver: switchingPy })
              : `Python ${worker.python_version ?? "..."} · ${
                  worker.env_label && worker.env_label !== "Base"
                    ? ".venv"
                    : "Base"
                }`}
          </button>
          {showPyPicker && (
            <div className="topbar-popover statusbar-popover py-picker">
              <div className="popover-title">{t("status.switchPyHeader")}</div>
              {(["3.11", "3.12", "3.13", "3.14"] as const).map((ver) => (
                <button
                  key={ver}
                  className={`py-opt ${worker.python_version?.startsWith(ver) ? "current" : ""}`}
                  onClick={() => {
                    setShowPyPicker(false);
                    onSwitchPythonVersion(ver);
                  }}
                >
                  <span>Python {ver}</span>
                  {worker.python_version?.startsWith(ver) && (
                    <span>● {t("status.active")}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="sb-sep">|</span>

        <button
          className="sb-btn"
          title={t("status.restartTitle")}
          onClick={onRestartWorker}
        >
          <RotateCcw size={11} /> {t("status.restart")}
        </button>
      </div>
    </footer>
  );
}
