import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { translate } from "../lib/i18n";
import { buildFileInsertContent, toRelativePath } from "../lib/paths";
import type {
  CellModel,
  CellType,
  DocumentTab,
  Language,
  RailTab,
  WorkspaceFile,
} from "../types";

interface UseWorkspaceFilesOptions {
  workspaceDir: string;
  drawerOpen: boolean;
  railTab: RailTab;
  terminalOpen: boolean;
  language: Language;
  cells: CellModel[];
  dependencies: string[];
  docPath: string | null;
  activeId: string;
  setFiles: React.Dispatch<React.SetStateAction<WorkspaceFile[]>>;
  setDocPath: React.Dispatch<React.SetStateAction<string | null>>;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setTabs: React.Dispatch<React.SetStateAction<DocumentTab[]>>;
  setActiveTabId: React.Dispatch<React.SetStateAction<string | null>>;
  setCells: React.Dispatch<React.SetStateAction<CellModel[]>>;
  setActiveId: React.Dispatch<React.SetStateAction<string>>;
  openDocumentFromPath: (path: string) => Promise<void>;
  addCell: (
    cellType: CellType,
    insertAt?: number,
    initialContent?: string,
    outVar?: string
  ) => void;
  updateCellContent: (cellId: string, content: string) => void;
  showToast: (msg: string) => void;
}

export function useWorkspaceFiles({
  workspaceDir,
  drawerOpen,
  railTab,
  terminalOpen,
  language,
  cells,
  dependencies,
  docPath,
  activeId,
  setFiles,
  setDocPath,
  setDirty,
  setTabs,
  setActiveTabId,
  setCells,
  setActiveId,
  openDocumentFromPath,
  addCell,
  updateCellContent,
  showToast,
}: UseWorkspaceFilesOptions) {
  const refreshFiles = async () => {
    try {
      const f = await invoke<WorkspaceFile[]>("list_workspace_files");
      setFiles((prev) => {
        if (
          prev.length === f.length &&
          prev.every(
            (p, i) => p.path === f[i].path && p.size_bytes === f[i].size_bytes
          )
        ) {
          return prev;
        }
        return f;
      });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!workspaceDir) return;
    const onFocus = () => {
      void refreshFiles();
    };
    window.addEventListener("focus", onFocus);
    const timer = setInterval(() => {
      if ((drawerOpen && railTab === "files") || terminalOpen) {
        void refreshFiles();
      }
    }, 2500);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [workspaceDir, drawerOpen, railTab, terminalOpen]);

  const handleCreateWorkspaceFile = async (name: string): Promise<boolean> => {
    try {
      const createdPath = await invoke<string>("create_workspace_file", {
        name,
      });
      await refreshFiles();
      const lower = name.toLowerCase();
      if (
        lower.endsWith(".py") ||
        lower.endsWith(".ipynb") ||
        lower.endsWith(".md") ||
        lower.endsWith(".sql")
      ) {
        await openDocumentFromPath(createdPath);
      }
      showToast(translate(language, "toast.fileCreated", { name }));
      return true;
    } catch (err) {
      showToast(String(err));
      return false;
    }
  };

  const handleRenameWorkspaceFile = async (
    oldPath: string,
    newName: string
  ): Promise<boolean> => {
    try {
      const newPath = await invoke<string>("rename_workspace_file", {
        oldPath,
        newName,
      });
      const newTitle = newPath.split("/").pop() ?? newName;
      if (docPath === oldPath) {
        setDocPath(newPath);
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.docPath === oldPath
            ? { ...t, docPath: newPath, title: newTitle }
            : t
        )
      );
      await refreshFiles();
      showToast(translate(language, "toast.fileRenamed", { name: newTitle }));
      return true;
    } catch (err) {
      showToast(String(err));
      return false;
    }
  };

  const handleDeleteWorkspaceFile = async (
    path: string,
    name: string
  ): Promise<boolean> => {
    try {
      await invoke("delete_workspace_file", { path });
      if (docPath === path) {
        setDocPath(null);
        setDirty(true);
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.docPath === path ? { ...t, docPath: null, dirty: true } : t
        )
      );
      await refreshFiles();
      showToast(translate(language, "toast.fileDeleted", { name }));
      return true;
    } catch (err) {
      showToast(String(err));
      return false;
    }
  };

  // Native Finder/OS Drag & Drop -> insert relative path into active cell
  const dropStateRef = useRef({
    activeId,
    workspaceDir,
    cells,
    language,
    updateCellContent,
    showToast,
  });
  dropStateRef.current = {
    activeId,
    workspaceDir,
    cells,
    language,
    updateCellContent,
    showToast,
  };

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        const paths = event.payload.paths;
        if (!paths || paths.length === 0) return;
        const {
          activeId: curActive,
          workspaceDir: curDir,
          cells: curCells,
          language: curLang,
          updateCellContent: curUpdate,
          showToast: curToast,
        } = dropStateRef.current;
        const target =
          curCells.find((c) => c.id === curActive) ??
          curCells[curCells.length - 1];
        if (!target) return;

        const rel = toRelativePath(curDir, paths[0]);
        const nextContent = buildFileInsertContent(
          rel,
          target.cell_type,
          target.content
        );
        curUpdate(target.id, nextContent);
        curToast(translate(curLang, "toast.pathInserted", { path: rel }));
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  const handleLoadDatasetDialog = async () => {
    try {
      const picked = await openDialog({
        multiple: false,
        directory: false,
        defaultPath: workspaceDir || undefined,
        filters: [
          {
            name: "Datasets",
            extensions: ["csv", "parquet", "xlsx", "xls", "json", "tsv"],
          },
        ],
      });
      if (!picked || typeof picked !== "string") return;
      const rel = toRelativePath(workspaceDir, picked);
      const snippet = buildFileInsertContent(rel, "py", "");

      if (cells.length === 0) {
        const firstCell: CellModel = {
          id: "c1",
          cell_type: "py",
          content: snippet,
          status: "stale",
        };
        const newTab: DocumentTab = {
          id: `tab-${Date.now()}`,
          docPath: null,
          title: translate(language, "topbar.untitled"),
          cells: [firstCell],
          dependencies: [...dependencies],
          dirty: true,
          activeId: firstCell.id,
          pinnedId: null,
          viewMode: "cells",
          rawText: "",
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        setCells([firstCell]);
        setActiveId(firstCell.id);
        setDocPath(null);
        setDirty(true);
      } else {
        addCell("py", undefined, snippet);
      }
      showToast(translate(language, "toast.datasetLoaded", { name: rel }));
    } catch {
      // ignore cancelled dialog
    }
  };

  const handleInsertFilePath = async (cellId: string) => {
    try {
      const picked = await openDialog({
        multiple: false,
        directory: false,
        defaultPath: workspaceDir || undefined,
      });
      if (!picked || typeof picked !== "string") return;
      const target = cells.find((c) => c.id === cellId);
      if (!target) return;
      const rel = toRelativePath(workspaceDir, picked);
      const nextContent = buildFileInsertContent(
        rel,
        target.cell_type,
        target.content
      );
      updateCellContent(cellId, nextContent);
      showToast(translate(language, "toast.pathInserted", { path: rel }));
    } catch {
      // ignore cancelled dialog
    }
  };

  return {
    refreshFiles,
    handleCreateWorkspaceFile,
    handleRenameWorkspaceFile,
    handleDeleteWorkspaceFile,
    handleLoadDatasetDialog,
    handleInsertFilePath,
  };
}
