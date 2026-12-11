import { useState } from "react";
import { useI18n } from "../../lib/i18nContext";
import { buildOutlineItems } from "../../lib/outline";
import type { CellModel } from "../../types";

interface OutlineDrawerProps {
  cells: CellModel[];
  activeId: string;
  onSelectCell: (cellId: string) => void;
}

export function OutlineDrawer({
  cells,
  activeId,
  onSelectCell,
}: OutlineDrawerProps) {
  const { t } = useI18n();
  const [outlineOnlyHeadings, setOutlineOnlyHeadings] = useState(false);

  const allEntries = buildOutlineItems(cells);
  const visibleEntries = outlineOnlyHeadings
    ? allEntries.filter((e) => e.isHeading)
    : allEntries;

  return (
    <div className="drawer-body">
      <div className="drawer-head-row">
        <div className="drawer-title">{t("outline.title")}</div>
        <button
          className={`mini-action-btn outline-filter-btn ${
            outlineOnlyHeadings ? "active" : ""
          }`}
          onClick={() => setOutlineOnlyHeadings((v) => !v)}
          title={t("outline.headingsTitle")}
        >
          {t("outline.headingsBtn")}
        </button>
      </div>
      {cells.length === 0 ? (
        <div className="empty-hint">{t("outline.emptyDoc")}</div>
      ) : visibleEntries.length === 0 ? (
        <div className="empty-hint">{t("outline.noHeadings")}</div>
      ) : (
        <div className="outline-rows">
          {visibleEntries.map((entry) => {
            const { cell, index, label, isHeading, isProse, indentLevel, badge } =
              entry;
            const isSelected = activeId === cell.id;
            const num = String(index + 1).padStart(2, "0");
            const statusTooltip =
              cell.status === "error"
                ? t("outline.statusError")
                : cell.status === "stale"
                  ? t("outline.statusStale")
                  : cell.status === "running"
                    ? t("outline.statusRunning")
                    : "";
            return (
              <button
                key={cell.id}
                className={`outline-row ${isSelected ? "selected" : ""} ${
                  isHeading ? "is-heading" : ""
                } ${isProse ? "is-prose" : ""}`}
                style={{ paddingLeft: `${8 + indentLevel * 10}px` }}
                title={`#${num} · ${cell.cell_type.toUpperCase()}${statusTooltip} — ${label}`}
                onClick={() => {
                  onSelectCell(cell.id);
                  const el = document.getElementById(`cell-${cell.id}`);
                  if (el) {
                    el.scrollIntoView({ behavior: "smooth", block: "center" });
                  }
                }}
              >
                {badge && (
                  <span className={`outline-badge badge-${badge.toLowerCase()}`}>
                    {badge}
                  </span>
                )}
                <span className="outline-label">{label}</span>
                {cell.status === "error" && (
                  <span className="outline-dot dot-error" aria-label="Error" />
                )}
                {cell.status === "stale" && (
                  <span className="outline-dot dot-stale" aria-label="Stale" />
                )}
                {cell.status === "running" && (
                  <span className="outline-dot dot-running" aria-label="Running" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
