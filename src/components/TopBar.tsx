import {
  Code2,
  Columns2,
  FileText,
  PanelLeft,
  PanelLeftClose,
} from "lucide-react";
import { useI18n } from "../lib/i18nContext";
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
          {dirty && hasCells ? "• " : ""}
          {docDisplayName}
        </span>
      </div>
      <div className="topbar-right">
        {hasCells && (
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
      </div>
    </header>
  );
}
