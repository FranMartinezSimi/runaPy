import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FilePlus2,
  FileText,
  FolderOpen,
  Table2,
} from "lucide-react";
import { formatBytes } from "../../lib/cells";
import { buildDatasetVarHint, groupWorkspaceFiles } from "../../lib/files";
import type { CellType, WorkspaceFile } from "../../types";

interface FilesDrawerProps {
  workspaceDir: string;
  files: WorkspaceFile[];
  docPath: string | null;
  onOpenFolder: () => void;
  onOpenFileDialog: () => void;
  onNewDocument: () => void;
  onLoadDatasetDialog: () => void;
  onOpenDocumentFromPath: (path: string) => void;
  onAddCell: (
    cellType: CellType,
    insertAt?: number,
    initialContent?: string,
    outVar?: string
  ) => void;
  onShowToast: (msg: string) => void;
}

export function FilesDrawer({
  workspaceDir,
  files,
  docPath,
  onOpenFolder,
  onOpenFileDialog,
  onNewDocument,
  onLoadDatasetDialog,
  onOpenDocumentFromPath,
  onAddCell,
  onShowToast,
}: FilesDrawerProps) {
  const [collapsedFileGroups, setCollapsedFileGroups] = useState<
    Record<string, boolean>
  >({});

  return (
    <div className="drawer-body">
      <div className="drawer-head-row">
        <div className="drawer-title">ARCHIVOS</div>
        <button className="mini-action-btn" onClick={onOpenFolder} title="Abrir carpeta de proyecto (Cmd+Shift+O)">
          Carpeta
        </button>
      </div>
      <div className="files-quick-actions">
        <button
          className="mini-action-btn files-act-btn"
          title="Crear nueva hoja en blanco (Cmd+N)"
          onClick={onNewDocument}
        >
          <FilePlus2 size={11} /> Nuevo
        </button>
        <button
          className="mini-action-btn files-act-btn"
          title="Abrir archivo .py o .ipynb (Cmd+O)"
          onClick={onOpenFileDialog}
        >
          <FolderOpen size={11} /> Abrir
        </button>
        <button
          className="mini-action-btn files-act-btn"
          title="Cargar dataset (.csv, .parquet, .xlsx, .json) en una celda"
          onClick={onLoadDatasetDialog}
        >
          <Table2 size={11} /> + CSV
        </button>
      </div>
      {workspaceDir ? (
        <div className="folder-pill" title={workspaceDir}>
          📁 {workspaceDir.split("/").pop() || workspaceDir}
        </div>
      ) : (
        <div className="empty-hint">
          Elegí una carpeta de proyecto para ver tus datasets y notebooks aquí.
        </div>
      )}

      {workspaceDir &&
        groupWorkspaceFiles(files).map(({ category: cat, label, files: list }) => {
          const isCollapsed = !!collapsedFileGroups[cat];
          return (
            <div key={cat} className="file-group">
              <button
                className="file-group-head"
                onClick={() =>
                  setCollapsedFileGroups((prev) => ({
                    ...prev,
                    [cat]: !prev[cat],
                  }))
                }
              >
                {isCollapsed ? (
                  <ChevronRight size={12} />
                ) : (
                  <ChevronDown size={12} />
                )}
                <span>
                  {label} ({list.length})
                </span>
              </button>
              {!isCollapsed &&
                (list.length === 0 ? (
                  <div className="file-empty">Vacío</div>
                ) : (
                  <div className="file-rows">
                    {list.map((f) => (
                      <button
                        key={f.path}
                        className={`file-row ${docPath === f.path ? "selected" : ""}`}
                        title={
                          cat === "dataset"
                            ? `${f.name} — clic para insertar SQL`
                            : f.path
                        }
                        onClick={() => {
                          if (cat === "document") {
                            onOpenDocumentFromPath(f.path);
                          } else if (cat === "dataset") {
                            const varHint = buildDatasetVarHint(f.name);
                            onAddCell(
                              "sql",
                              undefined,
                              `SELECT *\nFROM '${f.name}'`,
                              `df_${varHint}`
                            );
                            onShowToast(`Celda SQL creada para ${f.name}`);
                          }
                        }}
                      >
                        {cat === "dataset" ? (
                          <Table2 size={13} className="file-ic sql" />
                        ) : cat === "document" ? (
                          <FileCode size={13} className="file-ic py" />
                        ) : (
                          <FileText size={13} className="file-ic md" />
                        )}
                        <span className="file-row-name">{f.name}</span>
                        <span className="file-row-size">
                          {formatBytes(f.size_bytes)}
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          );
        })}
      <div className="drawer-footer">Ocultos: .venv, __pycache__</div>
    </div>
  );
}
