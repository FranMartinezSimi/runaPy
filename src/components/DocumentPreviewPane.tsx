import { useEffect } from "react";
import { AutoHeightHtmlFrame } from "./AutoHeightHtmlFrame";
import { MarkdownView } from "./MarkdownView";
import { getImages } from "../lib/cells";
import { useI18n } from "../lib/i18nContext";
import { extractMissingPackage } from "../lib/pypi";
import type { CellModel } from "../types";

interface DocumentPreviewPaneProps {
  cells: CellModel[];
  activeId: string;
  previewRowLimit: 10 | 20 | 30;
  pkgBusy: string | null;
  onSelectCell: (cellId: string) => void;
  onChangePreviewRowLimit: (limit: 10 | 20 | 30) => void;
  onInspectCellTable: (cellId: string) => void;
  onRunCell: (cellId: string) => void;
  onQuickInstall: (cellId: string, pkgName: string) => void;
  onOpenLightbox: (imageBase64: string) => void;
}

export function DocumentPreviewPane({
  cells,
  activeId,
  previewRowLimit,
  pkgBusy,
  onSelectCell,
  onChangePreviewRowLimit,
  onInspectCellTable,
  onRunCell,
  onQuickInstall,
  onOpenLightbox,
}: DocumentPreviewPaneProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!activeId) return;
    const el = document.getElementById(`preview-${activeId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeId]);

  return (
    <div className="doc-preview">
      {cells.map((cell, idx) => {
        const num = String(idx + 1).padStart(2, "0");
        const isFocused = cell.id === activeId;

        if (cell.cell_type === "md") {
          return (
            <article
              key={cell.id}
              id={`preview-${cell.id}`}
              className={`preview-block preview-md ${isFocused ? "focused" : ""}`}
              onClick={() => onSelectCell(cell.id)}
            >
              <MarkdownView content={cell.content} />
            </article>
          );
        }

        const res = cell.result;
        const imgs = getImages(res);
        return (
          <article
            key={cell.id}
            id={`preview-${cell.id}`}
            className={`preview-block ${isFocused ? "focused" : ""}`}
            onClick={() => onSelectCell(cell.id)}
          >
            <div className="preview-block-head">
              <span className="preview-ref">
                [{num}]{" "}
                {res?.var_name || cell.out_var || cell.cell_type.toUpperCase()}
              </span>
              <div className="preview-actions">
                {res?.is_sampled && (
                  <span className="preview-sample-tag">
                    {t("preview.sampleTag", {
                      rows: res.total_rows?.toLocaleString() ?? "0",
                      full: res.full_row_count?.toLocaleString() ?? "?",
                    })}
                  </span>
                )}
                {res?.kind === "table" && (
                  <>
                    <select
                      className="rows-select"
                      value={previewRowLimit}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onChangePreviewRowLimit(
                          Number(e.target.value) as 10 | 20 | 30
                        )
                      }
                      title={t("preview.rowsSelectTitle")}
                    >
                      <option value={10}>{t("preview.rowsOption", { n: 10 })}</option>
                      <option value={20}>{t("preview.rowsOption", { n: 20 })}</option>
                      <option value={30}>{t("preview.rowsOption", { n: 30 })}</option>
                    </select>
                    <button
                      className="preview-expand"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectCellTable(cell.id);
                      }}
                    >
                      {t("preview.inspect")}
                    </button>
                  </>
                )}
              </div>
            </div>

            {!res ? (
              <div className="preview-pending">
                <span>{t("preview.pending")}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRunCell(cell.id);
                  }}
                >
                  {t("preview.runUpToHere")}
                </button>
              </div>
            ) : !res.ok ? (
              <div className="preview-err-note">
                <span>
                  {t("preview.errorNote", {
                    num,
                    type: res.error_type ?? "Error",
                  })}
                </span>
                {(() => {
                  const missingPkg = extractMissingPackage(res);
                  if (!missingPkg) return null;
                  return (
                    <button
                      className="quick-install-btn"
                      disabled={!!pkgBusy}
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickInstall(cell.id, missingPkg);
                      }}
                    >
                      {pkgBusy === missingPkg
                        ? t("cells.installingPkg", { pkg: missingPkg })
                        : t("cells.installAndRerun", { pkg: missingPkg })}
                    </button>
                  );
                })()}
              </div>
            ) : (
              <>
                {imgs.length > 0 && (
                  <div className="charts-wrap">
                    {imgs.map((b64, iIdx) => (
                      <img
                        key={iIdx}
                        src={`data:image/png;base64,${b64}`}
                        alt={t("preview.chartAlt", { num, idx: iIdx + 1 })}
                        title={t("preview.clickZoom")}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenLightbox(b64);
                        }}
                      />
                    ))}
                  </div>
                )}

                {res.kind === "html" && res.html_output && (
                  <AutoHeightHtmlFrame
                    id={`doc-${cell.id}`}
                    html={res.html_output}
                  />
                )}

                {res.kind === "table" && (
                  <div className="preview-table-wrap">
                    <div className="preview-table-scroll">
                      <table>
                        <thead>
                          <tr>
                            {(res.columns ?? []).map((col) => (
                              <th key={col.name}>
                                <div className="th-name">{col.name}</div>
                                <div className="th-meta">{col.dtype}</div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(res.rows ?? [])
                            .slice(0, previewRowLimit)
                            .map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((val, cIdx) => (
                                  <td key={cIdx}>
                                    {val === null ? (
                                      <span className="null-val">null</span>
                                    ) : (
                                      String(val)
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                    {(res.total_rows ?? 0) > previewRowLimit && (
                      <div className="preview-more">
                        {t("preview.showingMore", {
                          limit: previewRowLimit,
                          total: res.total_rows?.toLocaleString() ?? "0",
                        })}
                      </div>
                    )}
                  </div>
                )}

                {res.kind === "value" && (
                  <div className="preview-kpi">
                    <span className="kpi-value">{res.value_repr}</span>
                    <span className="kpi-type">{res.value_type}</span>
                  </div>
                )}

                {res.kind === "empty" && imgs.length === 0 && (
                  <div className="preview-muted">
                    {t("preview.noVisualOut", { ms: res.duration_ms })}
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
