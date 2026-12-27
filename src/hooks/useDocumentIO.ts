import { invoke } from "@tauri-apps/api/core";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { createBlankDocumentCells } from "../lib/cells";
import { buildHtmlReport } from "../lib/exportHtml";
import { getFileBaseName, isPathInsideDir } from "../lib/files";
import { translate } from "../lib/i18n";
import {
  createDocumentTab,
  detectDefaultViewMode,
  findTabByPath,
  isPlainTextOnlyFile,
} from "../lib/tabs";
import type {
  AppSettings,
  CellModel,
  DbConnection,
  DocumentFilePayload,
  DocumentTab,
  DocumentViewMode,
  EnvPromptState,
  ExecutionResult,
  PythonVersionOption,
  RailTab,
  WorkerStatus,
  WorkspaceFile,
  WorkspaceVar,
} from "../types";

interface UseDocumentIOOptions {
  cells: CellModel[];
  viewMode: DocumentViewMode;
  rawText: string;
  dependencies: string[];
  docPath: string | null;
  workspaceDir: string;
  settings: AppSettings;
  tabs: DocumentTab[];
  setTabs: React.Dispatch<React.SetStateAction<DocumentTab[]>>;
  setActiveTabId: React.Dispatch<React.SetStateAction<string | null>>;
  selectTab: (tabId: string) => void;
  setCells: React.Dispatch<React.SetStateAction<CellModel[]>>;
  setViewMode: React.Dispatch<React.SetStateAction<DocumentViewMode>>;
  setRawText: React.Dispatch<React.SetStateAction<string>>;
  setDependencies: React.Dispatch<React.SetStateAction<string[]>>;
  setDocPath: React.Dispatch<React.SetStateAction<string | null>>;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setWorkspaceDir: React.Dispatch<React.SetStateAction<string>>;
  setActiveId: React.Dispatch<React.SetStateAction<string>>;
  setPinnedId: React.Dispatch<React.SetStateAction<string | null>>;
  setInspectedVarOverride: React.Dispatch<
    React.SetStateAction<ExecutionResult | null>
  >;
  setVars: React.Dispatch<React.SetStateAction<WorkspaceVar[]>>;
  setConnections: React.Dispatch<React.SetStateAction<DbConnection[]>>;
  setFiles: React.Dispatch<React.SetStateAction<WorkspaceFile[]>>;
  setPeakRssMb: React.Dispatch<React.SetStateAction<number>>;
  setRailTab: React.Dispatch<React.SetStateAction<RailTab>>;
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setWorker: React.Dispatch<React.SetStateAction<WorkerStatus>>;
  setEnvPyVersion: React.Dispatch<React.SetStateAction<PythonVersionOption>>;
  setEnvPrompt: React.Dispatch<React.SetStateAction<EnvPromptState | null>>;
  refreshFiles: () => Promise<void>;
  onDocumentSaved?: (path: string) => void;
  showToast: (msg: string) => void;
}

export function useDocumentIO({
  cells,
  viewMode,
  rawText,
  dependencies,
  docPath,
  workspaceDir,
  settings,
  tabs,
  setTabs,
  setActiveTabId,
  selectTab,
  setCells,
  setViewMode,
  setRawText,
  setDependencies,
  setDocPath,
  setDirty,
  setWorkspaceDir,
  setActiveId,
  setPinnedId,
  setInspectedVarOverride,
  setVars,
  setConnections,
  setFiles,
  setPeakRssMb,
  setRailTab,
  setDrawerOpen,
  setWorker,
  setEnvPyVersion,
  setEnvPrompt,
  refreshFiles,
  onDocumentSaved,
  showToast,
}: UseDocumentIOOptions) {
  const buildDocPayload = (): DocumentFilePayload => ({
    dependencies,
    cells: cells.map((c) => ({
      id: c.id,
      cell_type: c.cell_type,
      out_var: c.out_var ?? null,
      content: c.content,
    })),
  });

  const createBlankDocument = async () => {
    const blank = createBlankDocumentCells();
    const newTab = createDocumentTab({
      docPath: null,
      viewMode: "cells",
      rawText: "",
      cells: blank,
      dependencies: [...dependencies],
      dirty: true,
      activeId: "c2",
      pinnedId: null,
    });
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    setCells(blank);
    setViewMode("cells");
    setRawText("");
    setActiveId("c2");
    setDocPath(null);
    setPinnedId(null);
    setInspectedVarOverride(null);
    setDirty(true);
  };

  const handleOpenFolder = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false });
      if (typeof selected === "string" && selected) {
        const list = await invoke<WorkspaceFile[]>("set_workspace_dir", {
          dir: selected,
        });
        setWorkspaceDir(selected);
        setFiles(list);
        setVars([]);
        setConnections([]);
        setInspectedVarOverride(null);
        setPinnedId(null);
        setPeakRssMb(0);
        // Switching project folder clears tabs from other folders for clean RAM isolation
        setTabs([]);
        setActiveTabId(null);
        setCells([]);
        setDocPath(null);
        setDirty(false);
        setRailTab("files");
        setDrawerOpen(true);
        const st = await invoke<WorkerStatus>("get_worker_status");
        setWorker(st);

        const envInfo = await invoke<{ has_venv: boolean; venv_ready: boolean }>(
          "check_project_env",
          { dir: selected }
        );
        if (!envInfo.has_venv) {
          setEnvPyVersion(settings.defaultPythonVersion);
          setEnvPrompt({ dir: selected, mode: "create" });
        } else if (!envInfo.venv_ready) {
          setEnvPrompt({ dir: selected, mode: "bootstrap" });
        } else {
          showToast(
            translate(settings.language, "toast.projectOpened", {
              name: getFileBaseName(selected),
            })
          );
        }
      }
    } catch (err) {
      showToast(
        translate(settings.language, "toast.folderOpenError", {
          err: String(err),
        })
      );
    }
  };

  const openDocumentFromPath = async (path: string) => {
    try {
      // If already open in a tab, switch to it immediately without reloading
      const existing = findTabByPath(tabs, path);
      if (existing) {
        selectTab(existing.id);
        showToast(
          translate(settings.language, "toast.tabActive", {
            title: existing.title,
          })
        );
        return;
      }

      const lastSep = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
      const parent = lastSep > 0 ? path.substring(0, lastSep) : "";
      const insideCurrentWorkspace = Boolean(
        workspaceDir && isPathInsideDir(path, workspaceDir)
      );
      const switchingFolder = Boolean(
        parent && workspaceDir && !insideCurrentWorkspace
      );

      if (switchingFolder) {
        await invoke("reset_worker_memory").catch(() => {});
        setVars([]);
        setConnections([]);
        setPeakRssMb(0);
      }

      const isIpynb = path.toLowerCase().endsWith(".ipynb");
      const plainTextOnly = isPlainTextOnlyFile(path);

      let loadedCells: CellModel[] = [];
      let loadedRawText = "";
      let finalDeps = [...dependencies];
      let nextMode: DocumentViewMode = "cells";

      if (plainTextOnly) {
        loadedRawText = await invoke<string>("read_text_file", { path });
        nextMode = "script";
        loadedCells = [
          {
            id: "c1",
            cell_type: path.toLowerCase().endsWith(".sql")
              ? "sql"
              : path.toLowerCase().endsWith(".md")
                ? "md"
                : "py",
            content: loadedRawText,
            status: "fresh",
          },
        ];
      } else {
        if (!isIpynb) {
          loadedRawText = await invoke<string>("read_text_file", { path }).catch(
            () => ""
          );
        }
        nextMode = detectDefaultViewMode(
          path,
          isIpynb ? undefined : loadedRawText,
          settings.defaultViewMode
        );
        const doc = await invoke<DocumentFilePayload>("load_document", { path });
        loadedCells =
          doc.cells.length > 0
            ? doc.cells.map((c) => ({
                id: c.id,
                cell_type: c.cell_type,
                out_var: c.out_var ?? undefined,
                content: c.content,
                status: c.cell_type === "md" ? "fresh" : "stale",
                editingMd: false,
              }))
            : [{ id: "c1", cell_type: "py", content: "", status: "stale" }];
        finalDeps =
          doc.dependencies.length > 0 ? doc.dependencies : [...dependencies];
      }

      const finalPath = isIpynb ? path.replace(/\.ipynb$/i, ".py") : path;
      const finalDirty = isIpynb;

      const newTab = createDocumentTab({
        docPath: finalPath,
        viewMode: nextMode,
        rawText: loadedRawText,
        cells: loadedCells,
        dependencies: finalDeps,
        dirty: finalDirty,
        activeId: loadedCells[0].id,
        pinnedId: null,
      });

      if (switchingFolder) {
        setTabs([newTab]);
      } else {
        setTabs((prev) => [...prev, newTab]);
      }
      setActiveTabId(newTab.id);
      setCells(loadedCells);
      setViewMode(nextMode);
      setRawText(loadedRawText);
      setDependencies(finalDeps);
      setActiveId(loadedCells[0].id);
      setPinnedId(null);
      setInspectedVarOverride(null);
      setDocPath(finalPath);
      setDirty(finalDirty);

      if (parent && !insideCurrentWorkspace) {
        const list = await invoke<WorkspaceFile[]>("set_workspace_dir", {
          dir: parent,
        });
        setWorkspaceDir(parent);
        setFiles(list);
      }

      if (isIpynb) {
        showToast(translate(settings.language, "toast.ipynbImported"));
      } else {
        showToast(
          translate(settings.language, "toast.openedInTab", {
            name: getFileBaseName(path),
          })
        );
      }
    } catch (err) {
      showToast(
        translate(settings.language, "toast.fileOpenError", {
          err: String(err),
        })
      );
    }
  };

  const handleOpenFileDialog = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: "Notebooks", extensions: ["py", "ipynb"] }],
      });
      if (typeof selected === "string" && selected) {
        await openDocumentFromPath(selected);
      }
    } catch (err) {
      showToast(`Error: ${String(err)}`);
    }
  };

  const handleSave = async (forceSaveAs = false) => {
    if (cells.length === 0 && !rawText) return;
    try {
      let targetPath = forceSaveAs ? null : docPath;
      if (!targetPath) {
        const chosen = await saveDialog({
          defaultPath: workspaceDir ? `${workspaceDir}/analisis.py` : "analisis.py",
          filters: [{ name: "Python Notebook (.py)", extensions: ["py"] }],
        });
        if (!chosen) return;
        targetPath = chosen;
      }
      if (viewMode === "script") {
        await invoke("save_text_file", { path: targetPath, content: rawText });
      } else {
        await invoke("save_document", { path: targetPath, doc: buildDocPayload() });
      }
      setDocPath(targetPath);
      setDirty(false);
      onDocumentSaved?.(targetPath);
      await refreshFiles();
      showToast(
        translate(settings.language, "toast.saved", {
          name: targetPath.split(/[\\/]/).pop() ?? targetPath,
        })
      );
    } catch (err) {
      showToast(
        translate(settings.language, "toast.saveError", { err: String(err) })
      );
    }
  };

  const switchViewMode = async (nextMode: DocumentViewMode) => {
    if (nextMode === viewMode) return;
    if (nextMode === "cells" && isPlainTextOnlyFile(docPath)) return;
    try {
      if (nextMode === "script") {
        const serialized = await invoke<string>("serialize_document_text", {
          doc: buildDocPayload(),
        });
        setRawText(serialized);
        setViewMode("script");
      } else {
        const parsed = await invoke<DocumentFilePayload>("parse_document_text", {
          raw: rawText,
        });
        const nextCells: CellModel[] =
          parsed.cells.length > 0
            ? parsed.cells.map((c) => ({
                id: c.id,
                cell_type: c.cell_type,
                out_var: c.out_var ?? undefined,
                content: c.content,
                status: c.cell_type === "md" ? "fresh" : "stale",
                editingMd: false,
              }))
            : [{ id: "c1", cell_type: "py", content: "", status: "stale" }];
        setCells(nextCells);
        if (parsed.dependencies.length > 0) {
          setDependencies(parsed.dependencies);
        }
        setActiveId(nextCells[0].id);
        setViewMode("cells");
      }
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleExportIpynb = async () => {
    if (cells.length === 0) return;
    try {
      const baseName = docPath
        ? docPath.split("/").pop()?.replace(/\.py$/i, ".ipynb") ?? "notebook.ipynb"
        : "notebook.ipynb";
      const chosen = await saveDialog({
        defaultPath: workspaceDir ? `${workspaceDir}/${baseName}` : baseName,
        filters: [{ name: "Jupyter Notebook (.ipynb)", extensions: ["ipynb"] }],
      });
      if (!chosen) return;
      await invoke("save_document", { path: chosen, doc: buildDocPayload() });
      await refreshFiles();
      showToast(
        translate(settings.language, "toast.exportedIpynb", {
          name: chosen.split("/").pop() ?? chosen,
        })
      );
    } catch (err) {
      showToast(
        translate(settings.language, "toast.exportIpynbError", {
          err: String(err),
        })
      );
    }
  };

  const handleExportHtml = async () => {
    if (cells.length === 0) return;
    try {
      const title = docPath?.split("/").pop() ?? "report.py";
      const chosen = await saveDialog({
        defaultPath: workspaceDir ? `${workspaceDir}/report.html` : "report.html",
        filters: [{ name: "HTML Report", extensions: ["html"] }],
      });
      if (!chosen) return;
      const html = buildHtmlReport(title, cells);
      await invoke("save_text_file", { path: chosen, content: html });
      await refreshFiles();
      showToast(
        translate(settings.language, "toast.exportedHtml", {
          name: chosen.split("/").pop() ?? chosen,
        })
      );
    } catch (err) {
      showToast(
        translate(settings.language, "toast.exportHtmlError", {
          err: String(err),
        })
      );
    }
  };

  const reloadDocumentFromPath = async (path: string) => {
    try {
      const doc = await invoke<DocumentFilePayload>("load_document", { path });
      const loadedCells: CellModel[] =
        doc.cells.length > 0
          ? doc.cells.map((c) => ({
              id: c.id,
              cell_type: c.cell_type,
              out_var: c.out_var ?? undefined,
              content: c.content,
              status: c.cell_type === "md" ? "fresh" : "stale",
              editingMd: false,
            }))
          : [{ id: "c1", cell_type: "py", content: "", status: "stale" }];

      const finalDeps =
        doc.dependencies.length > 0 ? doc.dependencies : [...dependencies];
      setCells(loadedCells);
      setDependencies(finalDeps);
      setActiveId(loadedCells[0].id);
      setPinnedId(null);
      setInspectedVarOverride(null);
      setDirty(false);
      showToast(
        translate(settings.language, "toast.reloadedFromDisk", {
          name: getFileBaseName(path),
        })
      );
    } catch (err) {
      showToast(
        translate(settings.language, "toast.fileOpenError", {
          err: String(err),
        })
      );
    }
  };

  return {
    buildDocPayload,
    createBlankDocument,
    handleOpenFolder,
    openDocumentFromPath,
    reloadDocumentFromPath,
    switchViewMode,
    handleOpenFileDialog,
    handleSave,
    handleExportIpynb,
    handleExportHtml,
  };
}
