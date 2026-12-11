import { Pin } from "lucide-react";
import { AutoHeightHtmlFrame } from "./AutoHeightHtmlFrame";
import { DocumentPreviewPane } from "./DocumentPreviewPane";
import { getImages } from "../lib/cells";
import { useI18n } from "../lib/i18nContext";
import type {
  CellModel,
  ExecutionResult,
  InspectorTab,
  RightMode,
  TablePageState,
  WorkerStatus,
} from "../types";

interface InspectorPaneProps {
  cells: CellModel[];
  activeId: string;
  activeIndex: number;
  pinnedId: string | null;
  inspectedCell: CellModel | undefined;
  inspectedIndex: number;
  inspectedVarOverride: ExecutionResult | null;
  rightMode: RightMode;
  inspectorTab: InspectorTab;
  previewRowLimit: 10 | 20 | 30;
  tablePage: TablePageState;
  worker: WorkerStatus;
  pkgBusy: string | null;
  onChangeRightMode: (mode: RightMode) => void;
  onChangeInspectorTab: (tab: InspectorTab) => void;
  onTogglePin: () => void;
  onClearPin: () => void;
  onSelectCell: (cellId: string) => void;
  onChangePreviewRowLimit: (limit: 10 | 20 | 30) => void;
  onInspectCellTable: (cellId: string) => void;
  onRunCell: (cellId: string, sampleOverride?: boolean) => void;
  onRunFullCell: (cellId: string) => void;
  onQuickInstall: (cellId: string, pkgName: string) => void;
  onOpenLightbox: (imageBase64: string) => void;
  onSortColumn: (varName: string, colName: string) => void;
  onLoadTablePage: (
    varName: string,
    offset: number,
    sortBy: string | null,
    sortDir: "asc" | "desc",
    limitOverride?: 10 | 20 | 30
  ) => void;
}

export function InspectorPane({
  cells,
  activeId,
  activeIndex,
  pinnedId,
  inspectedCell,
  inspectedIndex,
  inspectedVarOverride,
  rightMode,
  inspectorTab,
  previewRowLimit,
  tablePage,
  worker,
  pkgBusy,
  onChangeRightMode,
  onChangeInspectorTab,
  onTogglePin,
  onClearPin,
  onSelectCell,
  onChangePreviewRowLimit,
  onInspectCellTable,
  onRunCell,
  onRunFullCell,
  onQuickInstall,
  onOpenLightbox,
  onSortColumn,
  onLoadTablePage,
}: InspectorPaneProps) {
  const { t } = useI18n();
  const activeInspectorRes = inspectedVarOverride ?? inspectedCell?.result;
  const tableOut =
    activeInspectorRes?.kind === "table" ? activeInspectorRes : null;
  const inspectorImages = getImages(activeInspectorRes);
  const inspNum = String(inspectedIndex).padStart(2, "0");
  const actNum = String(activeIndex).padStart(2, "0");

  return (
    <section className="inspector">
      <div className="inspector-head">
        <div className="mode-switch">
          <button
            className={`tab-btn ${rightMode === "document" ? "active" : ""}`}
            onClick={() => onChangeRightMode("document")}
          >
            {t("inspector.docView")}
          </button>
          <button
            className={`tab-btn ${rightMode === "inspector" ? "active" : ""}`}
            onClick={() => onChangeRightMode("inspector")}
          >
            {t("inspector.tabName")}{" "}
            {inspectedVarOverride?.var_name
              ? `[${inspectedVarOverride.var_name}]`
              : `[${inspNum}]`}
          </button>
        </div>

        {rightMode === "inspector" ? (
          <div className="pin-grp">
            <button
              className={`pin-btn ${pinnedId ? "pinned" : ""}`}
              onClick={onTogglePin}
            >
              <Pin size={11} />
              {pinnedId
                ? t("inspector.pinnedAt", { num: inspNum })
                : t("inspector.pin")}
            </button>
            {pinnedId && pinnedId !== activeId && (
              <button className="jump-btn" onClick={onClearPin}>
                {t("inspector.viewActive", { num: actNum })}
              </button>
            )}
          </div>
        ) : (
          <span className="insp-meta">{t("inspector.liveReportMeta")}</span>
        )}
      </div>

      {rightMode === "document" ? (
        <DocumentPreviewPane
          cells={cells}
          activeId={activeId}
          previewRowLimit={previewRowLimit}
          pkgBusy={pkgBusy}
          onSelectCell={onSelectCell}
          onChangePreviewRowLimit={onChangePreviewRowLimit}
          onInspectCellTable={onInspectCellTable}
          onRunCell={(cellId) => onRunCell(cellId)}
          onQuickInstall={onQuickInstall}
          onOpenLightbox={onOpenLightbox}
        />
      ) : (
        <>
          {tableOut?.is_sampled && (
            <div className="sample-banner">
              <span>
                {t("inspector.sampleBanner", {
                  rows: (tableOut.total_rows ?? 0).toLocaleString(),
                  full: tableOut.full_row_count?.toLocaleString() ?? "?",
                })}
              </span>
              <button
                onClick={() => {
                  if (inspectedCell) onRunFullCell(inspectedCell.id);
                }}
              >
                {t("inspector.runFull")}
              </button>
            </div>
          )}

          <div className="inspector-tabs">
            {(
              [
                ["table", t("inspector.tabTable")],
                ["schema", t("inspector.tabSchema")],
                ["chart", t("inspector.tabChart", { count: inspectorImages.length })],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                className={`tab-btn ${inspectorTab === k ? "active" : ""}`}
                onClick={() => onChangeInspectorTab(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="inspector-content">
            {!activeInspectorRes ? (
              <div className="empty-inspector">
                {t("inspector.emptyHintBefore")} <strong>▶</strong>{" "}
                {t("inspector.emptyHintMid")} <code>Cmd+Enter</code>{" "}
                {t("inspector.emptyHintAfter")}
              </div>
            ) : !activeInspectorRes.ok ? (
              <pre className="error-panel">
                {activeInspectorRes.traceback || activeInspectorRes.error_msg}
              </pre>
            ) : inspectorTab === "table" && tableOut ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {(tableOut.columns ?? []).map((col) => {
                        const canSort = !!tableOut.var_name;
                        const isSorted = tablePage.sortBy === col.name;
                        return (
                          <th
                            key={col.name}
                            className={canSort ? "sortable-th" : ""}
                            onClick={() => {
                              if (tableOut.var_name) {
                                onSortColumn(tableOut.var_name, col.name);
                              }
                            }}
                          >
                            <div className="th-name">
                              {col.name}{" "}
                              {isSorted
                                ? tablePage.sortDir === "asc"
                                  ? "▲"
                                  : "▼"
                                : ""}
                            </div>
                            <div className="th-meta">
                              {col.dtype} · {col.null_pct}% ∅
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {(tableOut.rows ?? []).map((row, rIdx) => (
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
            ) : inspectorTab === "schema" && tableOut ? (
              <div className="schema-list">
                {(tableOut.columns ?? []).map((col) => (
                  <div key={col.name} className="schema-row">
                    <strong>{col.name}</strong>
                    <span className="th-meta">{col.dtype}</span>
                    <span>{t("inspector.nullsPct", { pct: col.null_pct })}</span>
                  </div>
                ))}
              </div>
            ) : activeInspectorRes.kind === "html" &&
              activeInspectorRes.html_output ? (
              <AutoHeightHtmlFrame
                id={`insp-${inspectedCell?.id ?? "active"}`}
                html={activeInspectorRes.html_output}
                full
              />
            ) : inspectorImages.length > 0 ? (
              <div className="charts-wrap">
                {inspectorImages.map((b64, idx) => (
                  <img
                    key={idx}
                    src={`data:image/png;base64,${b64}`}
                    alt={t("inspector.chartAlt", { idx: idx + 1 })}
                    onClick={() => onOpenLightbox(b64)}
                  />
                ))}
              </div>
            ) : activeInspectorRes.kind === "value" ? (
              <div className="value-card">
                <div className="value-type">
                  {activeInspectorRes.value_type}
                </div>
                <pre>{activeInspectorRes.value_repr}</pre>
              </div>
            ) : (
              <div className="empty-inspector">
                {t("inspector.noTabularOut")}
              </div>
            )}
          </div>

          {inspectorTab === "table" && tableOut && tableOut.var_name && (
            <div className="pagination-bar">
              <button
                disabled={tablePage.offset === 0}
                onClick={() =>
                  onLoadTablePage(
                    tableOut.var_name!,
                    Math.max(0, tablePage.offset - tablePage.limit),
                    tablePage.sortBy,
                    tablePage.sortDir
                  )
                }
              >
                {t("inspector.prev")}
              </button>
              <div className="pag-center">
                <span>
                  {t("inspector.rowsRange", {
                    from: tablePage.offset + 1,
                    to: Math.min(
                      tablePage.offset + tablePage.limit,
                      tableOut.total_rows ?? 0
                    ),
                    total: (tableOut.total_rows ?? 0).toLocaleString(),
                  })}
                </span>
                <select
                  className="rows-select"
                  value={tablePage.limit}
                  onChange={(e) => {
                    const lim = Number(e.target.value) as 10 | 20 | 30;
                    onLoadTablePage(
                      tableOut.var_name!,
                      0,
                      tablePage.sortBy,
                      tablePage.sortDir,
                      lim
                    );
                  }}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                </select>
              </div>
              <button
                disabled={
                  tablePage.offset + tablePage.limit >=
                  (tableOut.total_rows ?? 0)
                }
                onClick={() =>
                  onLoadTablePage(
                    tableOut.var_name!,
                    tablePage.offset + tablePage.limit,
                    tablePage.sortBy,
                    tablePage.sortDir
                  )
                }
              >
                {t("inspector.next")}
              </button>
            </div>
          )}
        </>
      )}

      <div className="inspector-footer">
        <span>
          {activeInspectorRes?.ok
            ? `✓ ${activeInspectorRes.var_name || t("inspector.cellLabel", { num: inspNum })} · ${activeInspectorRes.duration_ms} ms`
            : t("inspector.ready")}
        </span>
        <span className="muted">
          {worker.running ? `PID ${worker.pid}` : t("inspector.noWorker")}
        </span>
      </div>
    </section>
  );
}
