import {
  Bug,
  Database,
  FolderOpen,
  KeyRound,
  ListTree,
  Package,
  Settings,
  TerminalSquare,
} from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { RailTab } from "../types";

interface IconRailProps {
  drawerOpen: boolean;
  railTab: RailTab;
  terminalOpen: boolean;
  debugPaused?: boolean;
  breakpointCount?: number;
  onToggleRailTab: (tab: RailTab) => void;
  onRefreshFiles: () => void;
  onRefreshVars: () => void;
  onRefreshConnections: () => void;
  onToggleTerminal: () => void;
}

export function IconRail({
  drawerOpen,
  railTab,
  terminalOpen,
  debugPaused = false,
  breakpointCount = 0,
  onToggleRailTab,
  onRefreshFiles,
  onRefreshVars,
  onRefreshConnections,
  onToggleTerminal,
}: IconRailProps) {
  const { t } = useI18n();

  return (
    <aside className="icon-rail">
      <div className="rail-group">
        <button
          className={`rail-btn ${drawerOpen && railTab === "outline" ? "active" : ""}`}
          title={t("rail.outline")}
          onClick={() => onToggleRailTab("outline")}
        >
          <ListTree size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "files" ? "active" : ""}`}
          title={t("rail.files")}
          onClick={() => {
            onToggleRailTab("files");
            onRefreshFiles();
          }}
        >
          <FolderOpen size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "vars" ? "active" : ""}`}
          title={t("rail.vars")}
          onClick={() => {
            onToggleRailTab("vars");
            onRefreshVars();
          }}
        >
          <Database size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "connections" ? "active" : ""}`}
          title={t("rail.connections")}
          onClick={() => {
            onToggleRailTab("connections");
            onRefreshConnections();
          }}
        >
          <KeyRound size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "debug" ? "active" : ""} ${debugPaused ? "is-debug-paused" : ""}`}
          title={t("rail.debug")}
          onClick={() => onToggleRailTab("debug")}
        >
          <Bug size={17} />
          {(debugPaused || breakpointCount > 0) && (
            <span
              className={`rail-badge ${debugPaused ? "is-paused" : ""}`}
              aria-hidden="true"
            >
              {debugPaused ? "●" : breakpointCount}
            </span>
          )}
        </button>
      </div>
      <div className="rail-group">
        <button
          className={`rail-btn ${terminalOpen ? "active" : ""}`}
          title={t("rail.terminal")}
          onClick={onToggleTerminal}
        >
          <TerminalSquare size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "packages" ? "active" : ""}`}
          title={t("rail.packages")}
          onClick={() => onToggleRailTab("packages")}
        >
          <Package size={17} />
        </button>
        <button
          className={`rail-btn profile-btn ${drawerOpen && railTab === "settings" ? "active" : ""}`}
          title={t("rail.settings")}
          onClick={() => onToggleRailTab("settings")}
        >
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
}
