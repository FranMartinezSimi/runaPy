import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Bug,
  Play,
  SkipForward,
  Square,
} from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { DebugAction, DebugEvalResult, DebugPausedState } from "../types";

interface DebugBarProps {
  paused: DebugPausedState;
  onCommand: (action: DebugAction, expr?: string) => Promise<DebugEvalResult>;
  onOpenDebugDrawer: () => void;
}

/**
 * Slim single-row stepping strip shown above the editor only while paused.
 * Detailed inspection (Locals, Watch, Call Stack, Breakpoints) lives in DebugDrawer.
 */
export function DebugBar({
  paused,
  onCommand,
  onOpenDebugDrawer,
}: DebugBarProps) {
  const { t } = useI18n();

  const locationLabel = paused.cell_id
    ? `[${paused.cell_id}]:${paused.line}`
    : `${paused.file.split(/[\\/]/).pop() ?? paused.file}:${paused.line}`;
  const topFrameName = paused.stackFrames[0]?.name ?? "<cell>";

  return (
    <div className="debug-bar" role="region" aria-label="Debugger controls">
      <div className="debug-bar-head">
        <button
          type="button"
          className="debug-bar-status is-clickable"
          onClick={onOpenDebugDrawer}
          title={t("debug.drawerTitle")}
        >
          <Bug size={13} className="debug-icon" />
          <strong>{t("debug.paused")}</strong>
          <span className="debug-loc">
            {locationLabel} · {topFrameName}
          </span>
        </button>

        <div className="debug-bar-controls">
          <button
            className="btn primary"
            title={t("debug.continue")}
            onClick={() => void onCommand("continue")}
          >
            <Play size={12} /> {t("debug.continue")}
          </button>
          <button
            className="btn"
            title={t("debug.stepOver")}
            onClick={() => void onCommand("next")}
          >
            <SkipForward size={12} /> {t("debug.stepOver")}
          </button>
          <button
            className="btn"
            title={t("debug.stepInto")}
            onClick={() => void onCommand("stepIn")}
          >
            <ArrowDownToLine size={12} /> {t("debug.stepInto")}
          </button>
          <button
            className="btn"
            title={t("debug.stepOut")}
            onClick={() => void onCommand("stepOut")}
          >
            <ArrowUpFromLine size={12} /> {t("debug.stepOut")}
          </button>
          <button
            className="btn danger"
            title={t("debug.stop")}
            onClick={() => void onCommand("stop")}
          >
            <Square size={12} /> {t("debug.stop")}
          </button>
        </div>
      </div>
    </div>
  );
}
