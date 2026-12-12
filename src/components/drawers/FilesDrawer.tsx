import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode,
  FilePlus,
  FilePlus2,
  FileText,
  FolderOpen,
  Pencil,
  RotateCw,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { formatBytes } from "../../lib/cells";
import {
  buildDatasetVarHint,
  getFileBaseName,
  groupWorkspaceFiles,
} from "../../lib/files";
import type { I18nKey } from "../../lib/i18n";
import { useI18n } from "../../lib/i18nContext";
import type { CellType, WorkspaceFile } from "../../types";

interface FilesDrawerProps {
  workspaceDir: string;
  files: WorkspaceFile[];
  docPath: string | null;
  onOpenFolder: () => void;
  onRefreshFiles: () => void;
  onOpenFileDialog: () => void;
  onNewDocument: () => void;
  onLoadDatasetDialog: () => void;
  onCreateFile: (name: string) => Promise<boolean>;
  onRenameFile: (oldPath: string, newName: string) => Promise<boolean>;
  onDeleteFile: (path: string, name: string) => Promise<boolean>;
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
  onRefreshFiles,
  onOpenFileDialog,
  onNewDocument,
  onLoadDatasetDialog,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onOpenDocumentFromPath,
  onAddCell,
  onShowToast,
}: FilesDrawerProps) {
  const { t } = useI18n();
  const [collapsedFileGroups, setCollapsedFileGroups] = useState<
    Record<string, boolean>
  >({});
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(
    null
  );
  const [busyPath, setBusyPath] = useState<string | null>(null);

  const createInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (creatingFile) {
      createInputRef.current?.focus();
    }
  }, [creatingFile]);

  useEffect(() => {
    if (renamingPath && renameInputRef.current) {
      const inp = renameInputRef.current;
      inp.focus();
      const dot = inp.value.lastIndexOf(".");
      inp.setSelectionRange(0, dot > 0 ? dot : inp.value.length);
    }
  }, [renamingPath]);

  const submitCreate = async () => {
    const trimmed = newFileName.trim();
    if (!trimmed) {
      setCreatingFile(false);
      return;
    }
    setBusyPath("__create__");
    const ok = await onCreateFile(trimmed);
    setBusyPath(null);
    if (ok) {
      setNewFileName("");
      setCreatingFile(false);
    }
  };

  const submitRename = async (oldPath: string, currentName: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === currentName) {
      setRenamingPath(null);
      return;
    }
    setBusyPath(oldPath);
    const ok = await onRenameFile(oldPath, trimmed);
    setBusyPath(null);
    if (ok) {
      setRenamingPath(null);
    }
  };

  const submitDelete = async (path: string, name: string) => {
    setBusyPath(path);
    await onDeleteFile(path, name);
    setBusyPath(null);
    setConfirmDeletePath(null);
  };

  return (
    <div className="drawer-body">
      <div className="drawer-head-row">
        <div className="drawer-title">{t("files.title")}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {workspaceDir && (
            <>
              <button
                className="mini-action-btn"
                onClick={() => {
                  setRenamingPath(null);
                  setConfirmDeletePath(null);
                  setNewFileName("");
                  setCreatingFile((v) => !v);
                }}
                title={t("files.createTitle")}
                style={{ padding: "3px 5px" }}
              >
                <FilePlus size={11} />
              </button>
              <button
                className="mini-action-btn"
                onClick={onRefreshFiles}
                title={t("files.refreshTitle")}
                style={{ padding: "3px 5px" }}
              >
                <RotateCw size={11} />
              </button>
            </>
          )}
          <button
            className="mini-action-btn"
            onClick={onOpenFolder}
            title={t("files.folderTitle")}
          >
            {t("files.folderBtn")}
          </button>
        </div>
      </div>
      <div className="files-quick-actions">
        <button
          className="mini-action-btn files-act-btn"
          title={t("files.newTitle")}
          onClick={onNewDocument}
        >
          <FilePlus2 size={11} /> {t("files.newBtn")}
        </button>
        <button
          className="mini-action-btn files-act-btn"
          title={t("files.openTitle")}
          onClick={onOpenFileDialog}
        >
          <FolderOpen size={11} /> {t("files.openBtn")}
        </button>
        <button
          className="mini-action-btn files-act-btn"
          title={t("files.csvTitle")}
          onClick={onLoadDatasetDialog}
        >
          <Table2 size={11} /> + CSV
        </button>
      </div>
      {workspaceDir ? (
        <div className="folder-pill" title={workspaceDir}>
          📁 {getFileBaseName(workspaceDir)}
        </div>
      ) : (
        <div className="empty-hint">{t("files.emptyHint")}</div>
      )}

      {workspaceDir && creatingFile && (
        <div className="file-inline-form">
          <input
            ref={createInputRef}
            type="text"
            className="file-inline-input"
            value={newFileName}
            disabled={busyPath === "__create__"}
            placeholder={t("files.createPlaceholder")}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void submitCreate();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setCreatingFile(false);
              }
            }}
          />
          <button
            className="file-inline-icon ok"
            title={t("files.createOk")}
            disabled={busyPath === "__create__"}
            onClick={() => void submitCreate()}
          >
            <Check size={11} />
          </button>
          <button
            className="file-inline-icon"
            title={t("files.cancel")}
            onClick={() => setCreatingFile(false)}
          >
            <X size={11} />
          </button>
        </div>
      )}

      {workspaceDir &&
        groupWorkspaceFiles(files).map(({ category: cat, files: list }) => {
          const isCollapsed = !!collapsedFileGroups[cat];
          const groupLabel = t(`files.group.${cat}` as I18nKey);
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
                  {groupLabel} ({list.length})
                </span>
              </button>
              {!isCollapsed &&
                (list.length === 0 ? (
                  <div className="file-empty">{t("files.emptyGroup")}</div>
                ) : (
                  <div className="file-rows">
                    {list.map((f) => {
                      const isRenaming = renamingPath === f.path;
                      const isDeleting = confirmDeletePath === f.path;
                      const isBusy = busyPath === f.path;

                      if (isRenaming) {
                        return (
                          <div key={f.path} className="file-inline-form">
                            <input
                              ref={renameInputRef}
                              type="text"
                              className="file-inline-input"
                              value={renameValue}
                              disabled={isBusy}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void submitRename(
                                    f.path,
                                    getFileBaseName(f.name)
                                  );
                                } else if (e.key === "Escape") {
                                  e.preventDefault();
                                  setRenamingPath(null);
                                }
                              }}
                            />
                            <button
                              className="file-inline-icon ok"
                              title={t("files.saveRename")}
                              disabled={isBusy}
                              onClick={() =>
                                void submitRename(
                                  f.path,
                                  getFileBaseName(f.name)
                                )
                              }
                            >
                              <Check size={11} />
                            </button>
                            <button
                              className="file-inline-icon"
                              title={t("files.cancel")}
                              onClick={() => setRenamingPath(null)}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        );
                      }

                      if (isDeleting) {
                        return (
                          <div key={f.path} className="file-delete-confirm">
                            <span
                              className="file-delete-label"
                              title={t("files.confirmDelete", { name: f.name })}
                            >
                              {t("files.confirmDelete", { name: f.name })}
                            </span>
                            <button
                              className="file-inline-icon danger"
                              title={t("files.confirmDeleteTitle")}
                              disabled={isBusy}
                              onClick={() => void submitDelete(f.path, f.name)}
                            >
                              {t("files.yes")}
                            </button>
                            <button
                              className="file-inline-icon"
                              title={t("files.cancel")}
                              disabled={isBusy}
                              onClick={() => setConfirmDeletePath(null)}
                            >
                              {t("files.no")}
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={f.path}
                          className={`file-row ${docPath === f.path ? "selected" : ""}`}
                          title={
                            cat === "dataset"
                              ? t("files.datasetTooltip", { name: f.name })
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
                              onShowToast(
                                t("files.sqlCreatedToast", { name: f.name })
                              );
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
                          <div
                            className="file-row-actions"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              className="file-inline-icon"
                              title={t("files.renameTooltip", { name: f.name })}
                              onClick={() => {
                                setCreatingFile(false);
                                setConfirmDeletePath(null);
                                setRenameValue(getFileBaseName(f.name));
                                setRenamingPath(f.path);
                              }}
                            >
                              <Pencil size={10} />
                            </button>
                            <button
                              className="file-inline-icon danger"
                              title={t("files.deleteTooltip", { name: f.name })}
                              onClick={() => {
                                setCreatingFile(false);
                                setRenamingPath(null);
                                setConfirmDeletePath(f.path);
                              }}
                            >
                              <Trash2 size={10} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
            </div>
          );
        })}
      <div className="drawer-footer">{t("files.hiddenFooter")}</div>
    </div>
  );
}
