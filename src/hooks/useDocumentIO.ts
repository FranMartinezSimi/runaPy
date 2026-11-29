import { invoke } from "@tauri-apps/api/core";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { createBlankDocumentCells } from "../lib/cells";
import { buildHtmlReport } from "../lib/exportHtml";
import type {
  AppSettings,
  CellModel,
  DbConnection,
  DocumentFilePayload,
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
  dependencies: string[];
  docPath: string | null;
  workspaceDir: string;
  settings: AppSettings;
  setCells: React.Dispatch<React.SetStateAction<CellModel[]>>;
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
  showToast: (msg: string) => void;
}

export function useDocumentIO({
  cells,
  dependencies,
  docPath,
  workspaceDir,
  settings,
  setCells,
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
    await invoke("reset_worker_memory").catch(() => {});
    setVars([]);
    setConnections([]);
    setPeakRssMb(0);
    const blank = createBlankDocumentCells();
    setCells(blank);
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
        if (docPath && !docPath.startsWith(selected)) {
          setCells([]);
          setDocPath(null);
          setDirty(false);
        } else {
          setCells((prev) =>
            prev.map((c) =>
              c.cell_type === "md"
                ? c
                : { ...c, status: "stale", result: undefined, lastRunHash: undefined }
            )
          );
        }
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
            `Proyecto abierto: ${selected.split("/").pop()} (.venv detectado y activo)`
          );
        }
      }
    } catch (err) {
      showToast(`Error abriendo carpeta: ${String(err)}`);
    }
  };

  const openDocumentFromPath = async (path: string) => {
    try {
      await invoke("reset_worker_memory").catch(() => {});
      setVars([]);
      setConnections([]);
      setPeakRssMb(0);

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
      setCells(loadedCells);
      if (doc.dependencies.length > 0) setDependencies(doc.dependencies);
      setActiveId(loadedCells[0].id);
      setPinnedId(null);
      setInspectedVarOverride(null);

      const parent = path.substring(0, path.lastIndexOf("/"));
      if (parent) {
        const list = await invoke<WorkspaceFile[]>("set_workspace_dir", {
          dir: parent,
        });
        setWorkspaceDir(parent);
        setFiles(list);
      }

      if (path.toLowerCase().endsWith(".ipynb")) {
        setDocPath(path.replace(/\.ipynb$/i, ".py"));
        setDirty(true);
        showToast("Notebook .ipynb importado — guardalo como .py con Cmd+S");
      } else {
        setDocPath(path);
        setDirty(false);
        showToast(`Abierto: ${path.split("/").pop()}`);
      }
    } catch (err) {
      showToast(`Error abriendo archivo: ${String(err)}`);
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
    if (cells.length === 0) return;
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
      await invoke("save_document", { path: targetPath, doc: buildDocPayload() });
      setDocPath(targetPath);
      setDirty(false);
      await refreshFiles();
      showToast(`Guardado: ${targetPath.split("/").pop()}`);
    } catch (err) {
      showToast(`Error guardando: ${String(err)}`);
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
      showToast(`Exportado .ipynb: ${chosen.split("/").pop()}`);
    } catch (err) {
      showToast(`Error exportando .ipynb: ${String(err)}`);
    }
  };

  const handleExportHtml = async () => {
    if (cells.length === 0) return;
    try {
      const title = docPath?.split("/").pop() ?? "informe.py";
      const chosen = await saveDialog({
        defaultPath: workspaceDir ? `${workspaceDir}/informe.html` : "informe.html",
        filters: [{ name: "Informe HTML", extensions: ["html"] }],
      });
      if (!chosen) return;
      const html = buildHtmlReport(title, cells);
      await invoke("save_text_file", { path: chosen, content: html });
      await refreshFiles();
      showToast(`Informe HTML exportado: ${chosen.split("/").pop()}`);
    } catch (err) {
      showToast(`Error exportando HTML: ${String(err)}`);
    }
  };

  return {
    buildDocPayload,
    createBlankDocument,
    handleOpenFolder,
    openDocumentFromPath,
    handleOpenFileDialog,
    handleSave,
    handleExportIpynb,
    handleExportHtml,
  };
}
