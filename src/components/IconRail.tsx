import {
  Database,
  FolderOpen,
  KeyRound,
  ListTree,
  Package,
  Settings,
  TerminalSquare,
} from "lucide-react";
import type { RailTab } from "../types";

interface IconRailProps {
  drawerOpen: boolean;
  railTab: RailTab;
  terminalOpen: boolean;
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
  onToggleRailTab,
  onRefreshFiles,
  onRefreshVars,
  onRefreshConnections,
  onToggleTerminal,
}: IconRailProps) {
  return (
    <aside className="icon-rail">
      <div className="rail-group">
        <button
          className={`rail-btn ${drawerOpen && railTab === "outline" ? "active" : ""}`}
          title="Índice (Cmd+B)"
          onClick={() => onToggleRailTab("outline")}
        >
          <ListTree size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "files" ? "active" : ""}`}
          title="Archivos por tipo (Cmd+B)"
          onClick={() => {
            onToggleRailTab("files");
            onRefreshFiles();
          }}
        >
          <FolderOpen size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "vars" ? "active" : ""}`}
          title="Variables en RAM"
          onClick={() => {
            onToggleRailTab("vars");
            onRefreshVars();
          }}
        >
          <Database size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "connections" ? "active" : ""}`}
          title="Conexiones DB (SQLite / Postgres / MySQL)"
          onClick={() => {
            onToggleRailTab("connections");
            onRefreshConnections();
          }}
        >
          <KeyRound size={17} />
        </button>
      </div>
      <div className="rail-group">
        <button
          className={`rail-btn ${terminalOpen ? "active" : ""}`}
          title="Terminal integrada (Ctrl+`)"
          onClick={onToggleTerminal}
        >
          <TerminalSquare size={17} />
        </button>
        <button
          className={`rail-btn ${drawerOpen && railTab === "packages" ? "active" : ""}`}
          title="Librerías (uv · PyPI)"
          onClick={() => onToggleRailTab("packages")}
        >
          <Package size={17} />
        </button>
        <button
          className={`rail-btn profile-btn ${drawerOpen && railTab === "settings" ? "active" : ""}`}
          title="Configuración y Entornos"
          onClick={() => onToggleRailTab("settings")}
        >
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
}
