import { FileCode, Plus, X } from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { DocumentTab } from "../types";

interface TabBarProps {
  tabs: DocumentTab[];
  activeTabId: string | null;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}: TabBarProps) {
  const { t } = useI18n();
  if (tabs.length === 0) return null;

  return (
    <div className="tabbar" role="tablist" aria-label={t("tabs.openTabs")}>
      <div className="tabbar-scroll">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              className={`tab-item ${isActive ? "active" : ""}`}
              title={tab.docPath ?? tab.title}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
            >
              <FileCode size={12} className="tab-icon" />
              <span className="tab-title">
                {tab.dirty ? "• " : ""}
                {tab.title}
              </span>
              <button
                className="tab-close"
                title={t("tabs.closeTab")}
                aria-label={t("tabs.closeTabNamed", { title: tab.title })}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <X size={11} />
              </button>
            </div>
          );
        })}
      </div>
      <button
        className="tab-add"
        title={t("tabs.newTab")}
        aria-label={t("tabs.newTabLabel")}
        onClick={onNewTab}
      >
        <Plus size={13} />
      </button>
    </div>
  );
}
