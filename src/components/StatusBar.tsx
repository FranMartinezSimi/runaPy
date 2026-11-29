import { useState } from "react";
import { RotateCcw, Square } from "lucide-react";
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
  const [showMonitor, setShowMonitor] = useState(false);
  const [showPyPicker, setShowPyPicker] = useState(false);

  return (
    <footer className="statusbar">
      <div className="statusbar-left">
        {hasCells && (
          <>
            {isRunningAny ? (
              <button className="sb-btn sb-danger" onClick={onCancelExecution}>
                <Square size={10} /> Detener (SIGINT)
              </button>
            ) : staleCount > 0 ? (
              <button className="sb-btn sb-stale" onClick={onRunStaleCells}>
                ⚡ Run Stale ({staleCount})
              </button>
            ) : (
              <span className="sb-text sb-ok">● Sincronizado</span>
            )}
            <span className="sb-sep">|</span>
            <button
              className={`sb-btn ${sampleMode ? "sb-stale" : ""}`}
              title={
                sampleMode
                  ? `Modo muestra activo (${sampleLimit.toLocaleString()} filas). Clic para cargar dataset completo.`
                  : "Dataset completo activo. Clic para volver a modo muestra."
              }
              onClick={onToggleSampleMode}
            >
              {sampleMode
                ? `Sample ${(sampleLimit / 1000).toFixed(0)}k`
                : "Dataset: Full"}
            </button>
          </>
        )}
      </div>

      <div className="statusbar-right">
        <div className="popover-anchor">
          <button
            className={`sb-btn ${isRunningAny ? "sb-stale" : ""}`}
            title="Abrir Monitor de CPU / RAM en vivo"
            onClick={() => {
              setShowMonitor((v) => !v);
              setShowPyPicker(false);
            }}
          >
            {worker.running
              ? isRunningAny
                ? `CPU ${(worker.cpu_pct ?? 0).toFixed(0)}% · ${Math.round(worker.rss_mb)} MB · ${runElapsedSec.toFixed(1)}s`
                : `${Math.round(worker.rss_mb)} MB RAM · ${(worker.cpu_pct ?? 0).toFixed(0)}% CPU`
              : "Iniciando worker..."}
          </button>
          {showMonitor && (
            <div className="topbar-popover statusbar-popover">
              <div className="popover-title">Monitor de Recursos (Árbol Worker)</div>
              <div className="metrics-grid">
                <div>
                  <span className="m-lbl">CPU Actual</span>
                  <strong>{(worker.cpu_pct ?? 0).toFixed(1)}%</strong>
                </div>
                <div>
                  <span className="m-lbl">RAM Actual</span>
                  <strong>{worker.rss_mb} MB</strong>
                </div>
                <div>
                  <span className="m-lbl">Pico RAM</span>
                  <strong>{peakRssMb.toFixed(1)} MB</strong>
                </div>
              </div>
              {metricsHistory.length > 1 && (
                <div className="spark-box">
                  <span className="m-lbl">
                    RAM (MB) — últimos {metricsHistory.length} ticks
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
                  Liberar RAM
                </button>
                <button
                  className="mini-action-btn danger-btn"
                  onClick={async () => {
                    await onForceKillWorker();
                    setShowMonitor(false);
                  }}
                >
                  Forzar cierre (SIGKILL)
                </button>
              </div>
            </div>
          )}
        </div>

        <span className="sb-sep">|</span>

        <div className="popover-anchor">
          <button
            className="sb-btn"
            title={`Python ${worker.python_version ?? "..."} · ${worker.env_label ?? "Base"} — Clic para cambiar versión`}
            disabled={!!switchingPy}
            onClick={() => {
              setShowPyPicker((v) => !v);
              setShowMonitor(false);
            }}
          >
            {switchingPy
              ? `Cambiando a ${switchingPy}...`
              : `Python ${worker.python_version ?? "..."} · ${
                  worker.env_label && worker.env_label !== "Base"
                    ? ".venv"
                    : "Base"
                }`}
          </button>
          {showPyPicker && (
            <div className="topbar-popover statusbar-popover py-picker">
              <div className="popover-title">Cambiar versión de Python (uv)</div>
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
                  {worker.python_version?.startsWith(ver) && <span>● Activa</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="sb-sep">|</span>

        <button className="sb-btn" title="Reiniciar worker" onClick={onRestartWorker}>
          <RotateCcw size={11} /> Reiniciar
        </button>
      </div>
    </footer>
  );
}
