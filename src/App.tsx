import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { CellsColumn } from "./components/CellsColumn";
import { EnvSetupModal } from "./components/EnvSetupModal";
import { IconRail } from "./components/IconRail";
import { InspectorPane } from "./components/InspectorPane";
import { LightboxModal } from "./components/LightboxModal";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { TerminalPanel } from "./components/TerminalPanel";
import { TopBar } from "./components/TopBar";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { ConnectionsDrawer } from "./components/drawers/ConnectionsDrawer";
import { FilesDrawer } from "./components/drawers/FilesDrawer";
import { OutlineDrawer } from "./components/drawers/OutlineDrawer";
import { PackagesDrawer } from "./components/drawers/PackagesDrawer";
import { SettingsDrawer } from "./components/drawers/SettingsDrawer";
import { VarsDrawer } from "./components/drawers/VarsDrawer";
import { useDocumentIO } from "./hooks/useDocumentIO";
import { useResizablePanes } from "./hooks/useResizablePanes";
import { useWorkerLifecycle } from "./hooks/useWorkerLifecycle";
import { computeCellHash, createEmptyCell, isCellStale } from "./lib/cells";
import { buildFileInsertContent, toRelativePath } from "./lib/paths";
import { loadSettings, saveSettings } from "./lib/settings";
import { closeTabAndPickNext, updateTabSnapshot } from "./lib/tabs";
import type {
  AppSettings,
  CellModel,
  CellType,
  DbConnection,
  DocumentTab,
  ExecutionResult,
  InspectorTab,
  RailTab,
  RightMode,
  TablePageState,
  ViewLayout,
  WorkspaceFile,
  WorkspaceVar,
} from "./types";

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cells, setCells] = useState<CellModel[]>([]);
  const [dependencies, setDependencies] = useState<string[]>([
    "duckdb",
    "pandas",
    "polars",
    "pyarrow",
    "matplotlib",
  ]);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [dirty, setDirty] = useState<boolean>(false);
  const [workspaceDir, setWorkspaceDir] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string>("");
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [railTab, setRailTab] = useState<RailTab>("files");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [terminalOpen, setTerminalOpen] = useState<boolean>(false);
  const [viewLayout, setViewLayout] = useState<ViewLayout>("both");
  const [rightMode, setRightMode] = useState<RightMode>("document");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("table");
  const [sampleMode, setSampleMode] = useState<boolean>(true);
  const [vars, setVars] = useState<WorkspaceVar[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [connections, setConnections] = useState<DbConnection[]>([]);
  const [pkgBusy, setPkgBusy] = useState<string | null>(null);
  const [isRunningAny, setIsRunningAny] = useState(false);

  const [inspectedVarOverride, setInspectedVarOverride] =
    useState<ExecutionResult | null>(null);
  const [previewRowLimit, setPreviewRowLimit] = useState<10 | 20 | 30>(10);
  const [tablePage, setTablePage] = useState<TablePageState>({
    offset: 0,
    limit: 10,
    sortBy: null,
    sortDir: "asc",
  });
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  const {
    terminalHeight,
    drawerWidth,
    splitPct,
    setDrawerWidth,
    setSplitPct,
    startTerminalResize,
    startDrawerResize,
    startSplitResize,
  } = useResizablePanes();

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const refreshFiles = async () => {
    try {
      const f = await invoke<WorkspaceFile[]>("list_workspace_files");
      setFiles(f);
    } catch {
      // ignore
    }
  };

  const refreshVars = async () => {
    try {
      const resp = await invoke<{ vars: WorkspaceVar[] }>("list_vars");
      setVars(resp.vars ?? []);
    } catch {
      // ignore
    }
  };

  const refreshConnections = async () => {
    try {
      const resp = await invoke<{ connections: DbConnection[] }>(
        "list_connections"
      );
      setConnections(resp.connections ?? []);
    } catch {
      // ignore
    }
  };

  const markExecutableCellsStale = () => {
    setCells((prev) =>
      prev.map((c) =>
        c.cell_type === "md"
          ? c
          : { ...c, status: "stale", lastRunHash: undefined }
      )
    );
  };

  const {
    worker,
    setWorker,
    metricsHistory,
    peakRssMb,
    setPeakRssMb,
    runElapsedSec,
    switchingPy,
    envBusy,
    envPrompt,
    setEnvPrompt,
    envPyVersion,
    setEnvPyVersion,
    handleInitProjectEnv,
    handleBootstrapExistingVenv,
    handleUseBaseEnv,
    handleSwitchPythonVersion,
    handleResetWorkerMemory,
    handleForceKillWorker,
    handleRestartWorker,
  } = useWorkerLifecycle({
    isRunningAny,
    workspaceDir,
    showToast,
    refreshFiles,
    onResetSessionState: (clearInspectedOverride) => {
      setVars([]);
      setConnections([]);
      if (clearInspectedOverride) setInspectedVarOverride(null);
    },
    markExecutableCellsStale,
  });

  const selectTab = (tabId: string) => {
    const target = tabs.find((t) => t.id === tabId);
    if (!target || target.id === activeTabId) return;
    setActiveTabId(target.id);
    setCells(target.cells);
    setDependencies(target.dependencies);
    setDocPath(target.docPath);
    setDirty(target.dirty);
    setActiveId(target.activeId);
    setPinnedId(target.pinnedId);
    setInspectedVarOverride(null);
  };

  const closeTab = (tabId: string) => {
    const { nextTabs, nextActiveTab } = closeTabAndPickNext(tabs, activeTabId, tabId);
    setTabs(nextTabs);
    if (!nextActiveTab) {
      setActiveTabId(null);
      setCells([]);
      setDocPath(null);
      setDirty(false);
      setActiveId("");
      setPinnedId(null);
      setInspectedVarOverride(null);
    } else if (nextActiveTab.id !== activeTabId) {
      setActiveTabId(nextActiveTab.id);
      setCells(nextActiveTab.cells);
      setDependencies(nextActiveTab.dependencies);
      setDocPath(nextActiveTab.docPath);
      setDirty(nextActiveTab.dirty);
      setActiveId(nextActiveTab.activeId);
      setPinnedId(nextActiveTab.pinnedId);
      setInspectedVarOverride(null);
    }
  };

  // Keep active tab snapshot synchronized with live editor state
  useEffect(() => {
    if (!activeTabId) return;
    setTabs((prev) =>
      updateTabSnapshot(prev, activeTabId, {
        cells,
        dependencies,
        docPath,
        dirty,
        activeId,
        pinnedId,
      })
    );
  }, [activeTabId, cells, dependencies, docPath, dirty, activeId, pinnedId]);

  const {
    buildDocPayload,
    createBlankDocument,
    handleOpenFolder,
    openDocumentFromPath,
    handleOpenFileDialog,
    handleSave,
    handleExportIpynb,
    handleExportHtml,
  } = useDocumentIO({
    cells,
    dependencies,
    docPath,
    workspaceDir,
    settings,
    tabs,
    setTabs,
    setActiveTabId,
    selectTab,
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
  });

  useEffect(() => {
    saveSettings(settings);
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.style.setProperty(
      "--editor-font-size",
      `${settings.editorFontSize}px`
    );
    const fontStack =
      settings.editorFontFamily === "SF Mono"
        ? "'SF Mono', Menlo, ui-monospace, monospace"
        : settings.editorFontFamily === "Fira Code"
          ? "'Fira Code', 'JetBrains Mono', ui-monospace, monospace"
          : "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
    document.documentElement.style.setProperty("--editor-font-family", fontStack);
  }, [settings]);

  const menuHandlersRef = useRef<{
    new: () => void;
    open_folder: () => void;
    open_file: () => void;
    save: () => void;
    save_as: () => void;
    export_ipynb: () => void;
    export_html: () => void;
    toggle_sidebar: () => void;
    toggle_terminal: () => void;
    close_tab: () => void;
    view_code: () => void;
    view_both: () => void;
    view_result: () => void;
  } | null>(null);

  menuHandlersRef.current = {
    new: () => createBlankDocument(),
    open_folder: () => handleOpenFolder(),
    open_file: () => handleOpenFileDialog(),
    save: () => handleSave(false),
    save_as: () => handleSave(true),
    export_ipynb: () => handleExportIpynb(),
    export_html: () => handleExportHtml(),
    toggle_sidebar: () => setDrawerOpen((o) => !o),
    toggle_terminal: () => setTerminalOpen((o) => !o),
    close_tab: () => {
      if (activeTabId) closeTab(activeTabId);
    },
    view_code: () => setViewLayout("code"),
    view_both: () => setViewLayout("both"),
    view_result: () => setViewLayout("result"),
  };

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    listen<string>("menu-action", (event) => {
      const action = event.payload as keyof NonNullable<
        typeof menuHandlersRef.current
      >;
      menuHandlersRef.current?.[action]?.();
    })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (e.shiftKey) {
          menuHandlersRef.current?.save_as();
        } else {
          menuHandlersRef.current?.save();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        menuHandlersRef.current?.open_file();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        menuHandlersRef.current?.toggle_sidebar();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "w") {
        e.preventDefault();
        menuHandlersRef.current?.close_tab();
      } else if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        menuHandlersRef.current?.toggle_terminal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Native Finder/OS Drag & Drop -> insert relative path into active cell
  const dropStateRef = useRef<{
    activeId: string;
    workspaceDir: string;
    cells: CellModel[];
  }>({ activeId: "", workspaceDir: "", cells: [] });
  dropStateRef.current = { activeId, workspaceDir, cells };

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        const paths = event.payload.paths;
        if (!paths || paths.length === 0) return;
        const { activeId: curActive, workspaceDir: curDir, cells: curCells } =
          dropStateRef.current;
        const target =
          curCells.find((c) => c.id === curActive) ?? curCells[curCells.length - 1];
        if (!target) return;

        const rel = toRelativePath(curDir, paths[0]);
        const nextContent = buildFileInsertContent(rel, target.cell_type, target.content);
        updateCellContent(target.id, nextContent);
        showToast(`Ruta insertada: ${rel}`);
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
          title: "sin_titulo.py",
          cells: [firstCell],
          dependencies: [...dependencies],
          dirty: true,
          activeId: firstCell.id,
          pinnedId: null,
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
      showToast(`Dataset cargado: ${rel}`);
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
      const nextContent = buildFileInsertContent(rel, target.cell_type, target.content);
      updateCellContent(cellId, nextContent);
      showToast(`Ruta insertada: ${rel}`);
    } catch {
      // ignore cancelled dialog
    }
  };

  const toggleRailTab = (tab: RailTab) => {
    if (railTab === tab && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setRailTab(tab);
      setDrawerOpen(true);
    }
  };

  const executeSingleCell = async (
    target: CellModel,
    useSample: boolean
  ): Promise<boolean> => {
    const runHash = computeCellHash(target, useSample, settings);
    setCells((prev) =>
      prev.map((c) => (c.id === target.id ? { ...c, status: "running" } : c))
    );

    try {
      let res: ExecutionResult;
      if (target.cell_type === "sql") {
        res = await invoke<ExecutionResult>("run_sql", {
          sql: target.content,
          outVar: target.out_var || "sql_result",
          sampleLimit: useSample ? settings.sampleLimit : null,
          outputFormat: settings.sqlOutputFormat,
        });
      } else {
        res = await invoke<ExecutionResult>("run_python", {
          code: target.content,
        });
      }

      setCells((prev) =>
        prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                status: res.ok ? "fresh" : "error",
                result: res,
                lastRunHash: res.ok ? runHash : undefined,
                consoleExpanded: !res.ok ? true : c.consoleExpanded,
              }
            : c
        )
      );
      setInspectedVarOverride(null);
      setTablePage({ offset: 0, limit: 10, sortBy: null, sortDir: "asc" });
      return res.ok;
    } catch (err) {
      const msg = String(err);
      setCells((prev) =>
        prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                status: "error",
                consoleExpanded: true,
                result: {
                  ok: false,
                  kind: "empty",
                  duration_ms: 0,
                  stdout: "",
                  stderr: msg,
                  error_type: "WorkerError",
                  error_msg: msg,
                  traceback: msg,
                },
              }
            : c
        )
      );
      return false;
    }
  };

  const runCell = async (
    cellId: string,
    sampleOverride?: boolean,
    advanceAfter = false,
    forceUpstream = false
  ) => {
    const idx = cells.findIndex((c) => c.id === cellId);
    if (idx === -1) return;
    const target = cells[idx];
    if (target.cell_type === "md") return;

    const useSample = sampleOverride ?? sampleMode;
    setIsRunningAny(true);
    try {
      let upstreamChanged = false;
      for (let i = 0; i < idx; i++) {
        const up = cells[i];
        if (up.cell_type === "md") continue;
        const needsRun =
          forceUpstream ||
          upstreamChanged ||
          isCellStale(up, useSample, settings);
        if (needsRun) {
          const ok = await executeSingleCell(up, useSample);
          if (!ok) return;
          upstreamChanged = true;
        }
      }
      await executeSingleCell(target, useSample);
      await refreshVars();
      if (settings.autoSaveOnRun && docPath) {
        await invoke("save_document", {
          path: docPath,
          doc: buildDocPayload(),
        }).catch(() => {});
        setDirty(false);
      }
      if (advanceAfter && idx + 1 < cells.length) {
        setActiveId(cells[idx + 1].id);
      }
    } finally {
      setIsRunningAny(false);
    }
  };

  const runStaleCells = async () => {
    setIsRunningAny(true);
    try {
      let upstreamChanged = false;
      for (const cell of cells) {
        if (cell.cell_type === "md") continue;
        if (upstreamChanged || isCellStale(cell, sampleMode, settings)) {
          const ok = await executeSingleCell(cell, sampleMode);
          if (!ok) break;
          upstreamChanged = true;
        }
      }
      await refreshVars();
    } finally {
      setIsRunningAny(false);
    }
  };

  const addCell = (
    cellType: CellType,
    insertAt?: number,
    initialContent?: string,
    outVar?: string
  ) => {
    const newCell = createEmptyCell(cellType, {
      cellCount: cells.length,
      initialContent,
      outVar,
    });
    setCells((prev) => {
      if (insertAt === undefined) return [...prev, newCell];
      const next = [...prev];
      next.splice(insertAt, 0, newCell);
      return next;
    });
    setActiveId(newCell.id);
    setDirty(true);
  };

  const deleteCell = (cellId: string) => {
    setCells((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((c) => c.id !== cellId);
      if (activeId === cellId) setActiveId(next[0].id);
      if (pinnedId === cellId) setPinnedId(null);
      return next;
    });
    setDirty(true);
  };

  const moveCell = (cellId: string, dir: -1 | 1) => {
    setCells((prev) => {
      const idx = prev.findIndex((c) => c.id === cellId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((c, i) =>
        i >= Math.min(idx, target) && c.cell_type !== "md" && c.status === "fresh"
          ? { ...c, status: "stale" }
          : c
      );
    });
    setDirty(true);
  };

  const duplicateCell = (cellId: string) => {
    const idx = cells.findIndex((c) => c.id === cellId);
    if (idx === -1) return;
    const orig = cells[idx];
    addCell(
      orig.cell_type,
      idx + 1,
      orig.content,
      orig.out_var ? `${orig.out_var}_2` : undefined
    );
  };

  const cycleCellType = (cellId: string) => {
    const order: CellType[] = ["py", "sql", "md"];
    setCells((prev) =>
      prev.map((c) => {
        if (c.id !== cellId) return c;
        const nextType = order[(order.indexOf(c.cell_type) + 1) % order.length];
        return {
          ...c,
          cell_type: nextType,
          out_var: nextType === "sql" ? c.out_var || "sql_result" : undefined,
          status: nextType === "md" ? "fresh" : "stale",
          editingMd: nextType === "md",
        };
      })
    );
    setDirty(true);
  };

  const updateCellContent = (cellId: string, content: string) => {
    setDirty(true);
    setCells((prev) => {
      const idx = prev.findIndex((c) => c.id === cellId);
      return prev.map((c, i) => {
        if (c.id === cellId) {
          const updated = { ...c, content };
          const hash = computeCellHash(updated, sampleMode, settings);
          const sameAsCached = c.lastRunHash && c.lastRunHash === hash;
          return {
            ...updated,
            status:
              c.cell_type === "md"
                ? "fresh"
                : sameAsCached
                  ? "fresh"
                  : "stale",
          };
        }
        if (i > idx && c.cell_type !== "md" && c.status === "fresh") {
          return { ...c, status: "stale" };
        }
        return c;
      });
    });
  };

  const handleInstallPkg = async (
    pkg: string
  ): Promise<{ ok: boolean; msg: string }> => {
    setPkgBusy(pkg);
    try {
      const msg = await invoke<string>("install_package", { package: pkg });
      if (!dependencies.includes(pkg)) {
        setDependencies((prev) => [...prev, pkg]);
        setDirty(true);
      }
      return { ok: true, msg };
    } catch (e) {
      return { ok: false, msg: String(e) };
    } finally {
      setPkgBusy(null);
    }
  };

  const handleQuickInstall = async (cellId: string, pkgName: string) => {
    setPkgBusy(pkgName);
    showToast(`Instalando '${pkgName}' con uv...`);
    try {
      await invoke<string>("install_package", { package: pkgName });
      if (!dependencies.includes(pkgName)) {
        setDependencies((prev) => [...prev, pkgName]);
        setDirty(true);
      }
      markExecutableCellsStale();
      showToast(`'${pkgName}' instalado — re-ejecutando celda...`);
      await runCell(cellId, undefined, false, true);
    } catch (e) {
      showToast(`Error instalando ${pkgName}: ${String(e)}`);
    } finally {
      setPkgBusy(null);
    }
  };

  const loadTablePage = async (
    varName: string,
    offset: number,
    sortBy: string | null,
    sortDir: "asc" | "desc",
    limitOverride?: 10 | 20 | 30
  ) => {
    const pageLimit = limitOverride ?? tablePage.limit;
    try {
      const res = await invoke<ExecutionResult>("fetch_rows", {
        varName,
        offset,
        limit: pageLimit,
        sortBy,
        sortDir,
      });
      setInspectedVarOverride({
        ...res,
        ok: true,
        kind: "table",
        duration_ms: 0,
        stdout: "",
        stderr: "",
      });
      setTablePage({ offset, limit: pageLimit, sortBy, sortDir });
      setRightMode("inspector");
      setInspectorTab("table");
    } catch (err) {
      showToast(`Error paginando ${varName}: ${String(err)}`);
    }
  };

  const handleSortColumn = (varName: string, colName: string) => {
    const nextDir: "asc" | "desc" =
      tablePage.sortBy === colName && tablePage.sortDir === "asc" ? "desc" : "asc";
    loadTablePage(varName, 0, colName, nextDir);
  };

  const staleCount = useMemo(
    () => cells.filter((c) => c.cell_type !== "md" && c.status === "stale").length,
    [cells]
  );

  const sqlSchema = useMemo(() => {
    const schema: Record<string, string[]> = {};
    for (const v of vars) {
      if (v.is_tabular && v.columns && v.columns.length > 0) {
        schema[v.name] = v.columns;
      }
    }
    return schema;
  }, [vars]);

  const workspaceFileNames = useMemo(() => files.map((f) => f.name), [files]);

  const inspectedCell = useMemo(() => {
    const id = pinnedId ?? activeId;
    return cells.find((c) => c.id === id) ?? cells[0];
  }, [cells, pinnedId, activeId]);

  const inspectedIndex = useMemo(
    () => cells.findIndex((c) => c.id === inspectedCell?.id) + 1,
    [cells, inspectedCell]
  );
  const activeIndex = useMemo(
    () => cells.findIndex((c) => c.id === activeId) + 1,
    [cells, activeId]
  );

  const docDisplayName =
    cells.length === 0
      ? "Runa"
      : docPath
        ? docPath.split("/").pop() ?? "sin_titulo.py"
        : "sin_titulo.py";

  return (
    <div className="app-shell">
      <TopBar
        drawerOpen={drawerOpen}
        onToggleDrawer={() => setDrawerOpen((o) => !o)}
        docDisplayName={docDisplayName}
        dirty={dirty}
        hasCells={cells.length > 0}
        viewLayout={viewLayout}
        onChangeViewLayout={setViewLayout}
      />

      {toast && <div className="toast-bar">{toast}</div>}

      <div className="workspace">
        <IconRail
          drawerOpen={drawerOpen}
          railTab={railTab}
          terminalOpen={terminalOpen}
          onToggleRailTab={toggleRailTab}
          onRefreshFiles={refreshFiles}
          onRefreshVars={refreshVars}
          onRefreshConnections={refreshConnections}
          onToggleTerminal={() => setTerminalOpen((o) => !o)}
        />

        {drawerOpen && (
          <>
            <aside className="drawer" style={{ width: drawerWidth }}>
              {railTab === "files" && (
                <FilesDrawer
                  workspaceDir={workspaceDir}
                  files={files}
                  docPath={docPath}
                  onOpenFolder={handleOpenFolder}
                  onOpenFileDialog={handleOpenFileDialog}
                  onNewDocument={createBlankDocument}
                  onLoadDatasetDialog={handleLoadDatasetDialog}
                  onOpenDocumentFromPath={openDocumentFromPath}
                  onAddCell={addCell}
                  onShowToast={showToast}
                />
              )}

              {railTab === "vars" && (
                <VarsDrawer
                  vars={vars}
                  onInspectTabularVar={(varName) =>
                    loadTablePage(varName, 0, null, "asc")
                  }
                />
              )}

              {railTab === "connections" && (
                <ConnectionsDrawer
                  connections={connections}
                  onRefreshConnections={refreshConnections}
                  onAddCell={addCell}
                  onShowToast={showToast}
                />
              )}

              {railTab === "packages" && (
                <PackagesDrawer
                  dependencies={dependencies}
                  pkgBusy={pkgBusy}
                  onInstallPackage={handleInstallPkg}
                />
              )}

              {railTab === "outline" && (
                <OutlineDrawer
                  cells={cells}
                  activeId={activeId}
                  onSelectCell={(cellId) => {
                    setActiveId(cellId);
                    setInspectedVarOverride(null);
                  }}
                />
              )}

              {railTab === "settings" && (
                <SettingsDrawer
                  settings={settings}
                  onUpdateSettings={setSettings}
                  worker={worker}
                  workspaceDir={workspaceDir}
                  envPyVersion={envPyVersion}
                  envBusy={envBusy}
                  onChangeEnvPyVersion={setEnvPyVersion}
                  onInitProjectEnv={handleInitProjectEnv}
                  onUseBaseEnv={handleUseBaseEnv}
                />
              )}
            </aside>
            <div
              className="resize-handle"
              title="Arrastrar para redimensionar"
              onMouseDown={startDrawerResize}
              onDoubleClick={() => setDrawerWidth(235)}
            />
          </>
        )}

        <div className="main-stage">
          <TabBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={selectTab}
            onCloseTab={closeTab}
            onNewTab={createBlankDocument}
          />
          {cells.length === 0 ? (
            <WelcomeScreen
              onOpenFolder={handleOpenFolder}
              onOpenFileDialog={handleOpenFileDialog}
              onCreateBlankDocument={createBlankDocument}
            />
          ) : (
            <div className="panes-area">
              {viewLayout !== "result" && (
                <CellsColumn
                  cells={cells}
                  activeId={activeId}
                  viewLayout={viewLayout}
                  splitPct={splitPct}
                  sqlSchema={sqlSchema}
                  workspaceFileNames={workspaceFileNames}
                  settings={settings}
                  pkgBusy={pkgBusy}
                  onSelectCell={(cellId) => {
                    setActiveId(cellId);
                    setInspectedVarOverride(null);
                  }}
                  onFocusCell={setActiveId}
                  onEditMarkdown={(cellId, editing) =>
                    setCells((prev) =>
                      prev.map((c) =>
                        c.id === cellId ? { ...c, editingMd: editing } : c
                      )
                    )
                  }
                  onUpdateCellContent={updateCellContent}
                  onUpdateOutVar={(cellId, outVar) => {
                    setDirty(true);
                    setCells((prev) =>
                      prev.map((c) =>
                        c.id === cellId
                          ? { ...c, out_var: outVar, status: "stale" }
                          : c
                      )
                    );
                  }}
                  onToggleConsole={(cellId) =>
                    setCells((prev) =>
                      prev.map((c) =>
                        c.id === cellId
                          ? { ...c, consoleExpanded: !c.consoleExpanded }
                          : c
                      )
                    )
                  }
                  onToggleStats={(cellId) =>
                    setCells((prev) =>
                      prev.map((c) =>
                        c.id === cellId
                          ? { ...c, statsExpanded: !c.statsExpanded }
                          : c
                      )
                    )
                  }
                  onRunCell={(cellId, advanceAfter) =>
                    runCell(cellId, undefined, advanceAfter)
                  }
                  onCycleCellType={cycleCellType}
                  onMoveCell={moveCell}
                  onDuplicateCell={duplicateCell}
                  onDeleteCell={deleteCell}
                  onAddCell={(cellType, insertAt) => addCell(cellType, insertAt)}
                  onQuickInstall={handleQuickInstall}
                  onInsertFilePath={handleInsertFilePath}
                />
              )}

              {viewLayout === "both" && (
                <div
                  className="resize-handle"
                  title="Arrastrar para redimensionar (doble clic para 50/50)"
                  onMouseDown={startSplitResize}
                  onDoubleClick={() => setSplitPct(50)}
                />
              )}

              {viewLayout !== "code" && (
                <InspectorPane
                  cells={cells}
                  activeId={activeId}
                  activeIndex={activeIndex}
                  pinnedId={pinnedId}
                  inspectedCell={inspectedCell}
                  inspectedIndex={inspectedIndex}
                  inspectedVarOverride={inspectedVarOverride}
                  rightMode={rightMode}
                  inspectorTab={inspectorTab}
                  previewRowLimit={previewRowLimit}
                  tablePage={tablePage}
                  worker={worker}
                  pkgBusy={pkgBusy}
                  onChangeRightMode={setRightMode}
                  onChangeInspectorTab={setInspectorTab}
                  onTogglePin={() =>
                    setPinnedId((p) => (p ? null : inspectedCell?.id ?? null))
                  }
                  onClearPin={() => setPinnedId(null)}
                  onSelectCell={setActiveId}
                  onChangePreviewRowLimit={setPreviewRowLimit}
                  onInspectCellTable={(cellId) => {
                    setActiveId(cellId);
                    setPinnedId(null);
                    setInspectedVarOverride(null);
                    setTablePage({
                      offset: 0,
                      limit: previewRowLimit,
                      sortBy: null,
                      sortDir: "asc",
                    });
                    setRightMode("inspector");
                    setInspectorTab("table");
                  }}
                  onRunCell={(cellId, sampleOverride) =>
                    runCell(cellId, sampleOverride)
                  }
                  onRunFullCell={(cellId) => {
                    setSampleMode(false);
                    runCell(cellId, false);
                  }}
                  onQuickInstall={handleQuickInstall}
                  onOpenLightbox={setLightboxImg}
                  onSortColumn={handleSortColumn}
                  onLoadTablePage={loadTablePage}
                />
              )}
            </div>
          )}

          <TerminalPanel
            visible={terminalOpen}
            height={terminalHeight}
            workspaceDir={workspaceDir}
            theme={settings.theme}
            onResizeStart={startTerminalResize}
            onClose={() => setTerminalOpen(false)}
          />
        </div>
      </div>

      <StatusBar
        hasCells={cells.length > 0}
        isRunningAny={isRunningAny}
        staleCount={staleCount}
        sampleMode={sampleMode}
        sampleLimit={settings.sampleLimit}
        worker={worker}
        runElapsedSec={runElapsedSec}
        peakRssMb={peakRssMb}
        metricsHistory={metricsHistory}
        switchingPy={switchingPy}
        onCancelExecution={() => invoke("cancel_execution").catch(() => {})}
        onRunStaleCells={runStaleCells}
        onToggleSampleMode={() => setSampleMode((s) => !s)}
        onResetWorkerMemory={handleResetWorkerMemory}
        onForceKillWorker={handleForceKillWorker}
        onSwitchPythonVersion={handleSwitchPythonVersion}
        onRestartWorker={handleRestartWorker}
      />

      <EnvSetupModal
        envPrompt={envPrompt}
        envBusy={envBusy}
        envPyVersion={envPyVersion}
        onChangeEnvPyVersion={setEnvPyVersion}
        onClose={() => setEnvPrompt(null)}
        onUseBaseEnv={handleUseBaseEnv}
        onBootstrapExistingVenv={handleBootstrapExistingVenv}
        onInitProjectEnv={handleInitProjectEnv}
      />

      <LightboxModal
        imageBase64={lightboxImg}
        onClose={() => setLightboxImg(null)}
      />
    </div>
  );
}
export default App;
