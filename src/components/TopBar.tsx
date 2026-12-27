import {
  Code2,
  Columns2,
  FileText,
  PanelLeft,
  PanelLeftClose,
  Play,
  RotateCw,
  Save,
  Settings,
  Square,
  Zap,
} from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { DocumentViewMode, ViewLayout } from "../types";

interface TopBarProps {
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  docDisplayName: string;
  dirty: boolean;
  hasDocument: boolean;
  viewMode: DocumentViewMode;
  canToggleViewMode: boolean;
  onSwitchViewMode: (mode: DocumentViewMode) => void;
  viewLayout: ViewLayout;
  onChangeViewLayout: (layout: ViewLayout) => void;
  isRunningAny: boolean;
  staleCount: number;
  onSave: () => void;
  onRunAll: () => void;
  onRunStale: () => void;
  onStop: () => void;
  onRestartWorker: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  drawerOpen,
  onToggleDrawer,
  docDisplayName,
  dirty,
  hasDocument,
  viewMode,
  canToggleViewMode,
  onSwitchViewMode,
  viewLayout,
  onChangeViewLayout,
  isRunningAny,
  staleCount,
  onSave,
  onRunAll,
  onRunStale,
  onStop,
  onRestartWorker,
  onOpenSettings,
}: TopBarProps) {
  const { t } = useI18n();

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-btn"
          title={drawerOpen ? t("topbar.hideSidebar") : t("topbar.showSidebar")}
          onClick={onToggleDrawer}
        >
          {drawerOpen ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}
        </button>
        <img src="/runa-logo.png" alt="Runa" className="topbar-logo" />
        <span className="doc-name" title={docDisplayName}>
          {dirty && hasDocument ? "• " : ""}
          {docDisplayName}
        </span>
      </div>

      {hasDocument && (
        <div className="topbar-center">
          <button
            className={`btn top-act-btn ${dirty ? "is-dirty" : ""}`}
            title={t("topbar.save")}
            onClick={onSave}
          >
            {dirty && <span className="dirty-dot" aria-hidden="true" />}
            <Save size={11} /> {t("topbar.saveShort")}
          </button>
          <button
            className="btn primary top-act-btn"
            disabled={isRunningAny}
            title={t("topbar.runAll")}
            onClick={onRunAll}
          >
            <Play size={11} /> {t("topbar.runAllShort")}
          </button>
          {viewMode === "cells" && staleCount > 0 && (
            <button
              className="btn stale-act-btn top-act-btn"
              disabled={isRunningAny}
              title={t("topbar.runStale")}
              onClick={onRunStale}
            >
              <Zap size={11} /> {t("topbar.staleShort", { count: staleCount })}
            </button>
          )}
          {isRunningAny && (
            <button
              className="btn danger top-act-btn"
              title={t("topbar.stop")}
              onClick={onStop}
            >
              <Square size={11} /> {t("topbar.stopShort")}
            </button>
          )}
          <button
            className="btn top-act-btn"
            title={t("topbar.restart")}
            onClick={onRestartWorker}
          >
            <RotateCw size={11} /> {t("topbar.restartShort")}
          </button>
        </div>
      )}

      <div className="topbar-right">
        {hasDocument && (
          <div className="mode-switch" title={t("topbar.switchMode")}>
            <button
              className={`mode-btn ${viewMode === "cells" ? "active" : ""}`}
              disabled={!canToggleViewMode}
              onClick={() => onSwitchViewMode("cells")}
            >
              CELLS
            </button>
            <button
              className={`mode-btn ${viewMode === "script" ? "active" : ""}`}
              disabled={!canToggleViewMode}
              onClick={() => onSwitchViewMode("script")}
            >
              SCRIPT
            </button>
          </div>
        )}

        {hasDocument && viewMode === "cells" && (
          <div className="layout-switch" title={t("topbar.switchLayout")}>
            <button
              className={`layout-btn icon-only ${viewLayout === "code" ? "active" : ""}`}
              title={t("topbar.codeOnly")}
              aria-label={t("topbar.codeOnly")}
              onClick={() => onChangeViewLayout("code")}
            >
              <Code2 size={14} />
            </button>
            <button
              className={`layout-btn icon-only ${viewLayout === "both" ? "active" : ""}`}
              title={t("topbar.codeAndResult")}
              aria-label={t("topbar.codeAndResult")}
              onClick={() => onChangeViewLayout("both")}
            >
              <Columns2 size={14} />
            </button>
            <button
              className={`layout-btn icon-only ${viewLayout === "result" ? "active" : ""}`}
              title={t("topbar.resultOnly")}
              aria-label={t("topbar.resultOnly")}
              onClick={() => onChangeViewLayout("result")}
            >
              <FileText size={14} />
            </button>
          </div>
        )}

        <button
          className="btn top-act-btn"
          title={t("topbar.settingsModal")}
          onClick={onOpenSettings}
        >
          <Settings size={12} /> ⌘,
        </button>
      </div>
    </header>
  );
}
