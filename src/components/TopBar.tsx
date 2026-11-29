import {
  Code2,
  Columns2,
  FileText,
  PanelLeft,
  PanelLeftClose,
} from "lucide-react";
import type { ViewLayout } from "../types";

interface TopBarProps {
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  docDisplayName: string;
  dirty: boolean;
  hasCells: boolean;
  viewLayout: ViewLayout;
  onChangeViewLayout: (layout: ViewLayout) => void;
}

export function TopBar({
  drawerOpen,
  onToggleDrawer,
  docDisplayName,
  dirty,
  hasCells,
  viewLayout,
  onChangeViewLayout,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-btn"
          title={
            drawerOpen
              ? "Ocultar panel lateral (Cmd+B)"
              : "Mostrar panel lateral (Cmd+B)"
          }
          onClick={onToggleDrawer}
        >
          {drawerOpen ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}
        </button>
        <img src="/runa-logo.png" alt="Runa" className="topbar-logo" />
        <span className="doc-name" title={docDisplayName}>
          {dirty && hasCells ? "• " : ""}
          {docDisplayName}
        </span>
      </div>
      <div className="topbar-right">
        {hasCells && (
          <div className="layout-switch" title="Cambiar distribución de paneles">
            <button
              className={`layout-btn icon-only ${viewLayout === "code" ? "active" : ""}`}
              title="Solo Código"
              aria-label="Solo Código"
              onClick={() => onChangeViewLayout("code")}
            >
              <Code2 size={14} />
            </button>
            <button
              className={`layout-btn icon-only ${viewLayout === "both" ? "active" : ""}`}
              title="Código + Resultado"
              aria-label="Código + Resultado"
              onClick={() => onChangeViewLayout("both")}
            >
              <Columns2 size={14} />
            </button>
            <button
              className={`layout-btn icon-only ${viewLayout === "result" ? "active" : ""}`}
              title="Solo Resultado"
              aria-label="Solo Resultado"
              onClick={() => onChangeViewLayout("result")}
            >
              <FileText size={14} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
