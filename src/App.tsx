import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CellsColumn } from "./components/CellsColumn";
import { DebugBar } from "./components/DebugBar";
import { EnvSetupModal } from "./components/EnvSetupModal";
import { IconRail } from "./components/IconRail";
import { InspectorPane } from "./components/InspectorPane";
import { LightboxModal } from "./components/LightboxModal";
import { ScriptEditorPane } from "./components/ScriptEditorPane";
import { SettingsModal } from "./components/SettingsModal";
import { StatusBar } from "./components/StatusBar";
import { TabBar } from "./components/TabBar";
import { TerminalPanel } from "./components/TerminalPanel";
import { TopBar } from "./components/TopBar";
import { WelcomeScreen } from "./components/WelcomeScreen";
import { ConnectionsDrawer } from "./components/drawers/ConnectionsDrawer";
import { DebugDrawer } from "./components/drawers/DebugDrawer";
import { FilesDrawer } from "./components/drawers/FilesDrawer";
import { OutlineDrawer } from "./components/drawers/OutlineDrawer";
import { PackagesDrawer } from "./components/drawers/PackagesDrawer";
import { SettingsDrawer } from "./components/drawers/SettingsDrawer";
import { VarsDrawer } from "./components/drawers/VarsDrawer";
import { useAiCli } from "./hooks/useAiCli";
import { useAppShortcuts } from "./hooks/useAppShortcuts";
import { useCellExecution } from "./hooks/useCellExecution";
import { useDebugger } from "./hooks/useDebugger";
import { useDocumentIO } from "./hooks/useDocumentIO";
import { useExternalFileWatch } from "./hooks/useExternalFileWatch";
import { useResizablePanes } from "./hooks/useResizablePanes";
import { useTabs } from "./hooks/useTabs";
import { useWorkerLifecycle } from "./hooks/useWorkerLifecycle";
import { useWorkspaceFiles } from "./hooks/useWorkspaceFiles";
import { translate } from "./lib/i18n";
import { I18nProvider } from "./lib/i18nContext";
import { loadSettings, saveSettings } from "./lib/settings";
import { isPlainTextOnlyFile } from "./lib/tabs";
import type {
  AppSettings,
  CellModel,
  DbConnection,
  DocumentViewMode,
  ExecutionResult,
  InspectorTab,
  RailTab,
  RightMode,
  TablePageState,
  ViewLayout,
  WorkspaceFile,
  WorkspaceVar,
} from "./types";

const DEFAULT_DEPS = ["duckdb", "pandas", "polars", "pyarrow", "matplotlib"];

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [cells, setCells] = useState<CellModel[]>([]);
  const [viewMode, setViewMode] = useState<DocumentViewMode>("cells");
  const [rawText, setRawText] = useState<string>("");
  const [scriptResult, setScriptResult] = useState<ExecutionResult | null>(null);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [dependencies, setDependencies] = useState<string[]>(DEFAULT_DEPS);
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

  const panes = useResizablePanes();
  const handleDebugPaused = useCallback(() => {
    setRailTab("debug");
    setDrawerOpen(true);
  }, []);
  const dbg = useDebugger(handleDebugPaused);
  const totalBreakpoints = useMemo(
    () =>
      Object.values(dbg.breakpointsByCell).reduce(
        (sum, lines) => sum + lines.length,
        0
      ),
    [dbg.breakpointsByCell]
  );
  const { aiClis, refreshAiClis, aiEnabled, terminalAiLauncher } =
    useAiCli(settings);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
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

  const { tabs, setTabs, activeTabId, setActiveTabId, selectTab, closeTab } =
    useTabs({
      cells,
      viewMode,
      rawText,
      dependencies,
      docPath,
      dirty,
      activeId,
      pinnedId,
      setCells,
      setViewMode,
      setRawText,
      setDependencies,
      setDocPath,
      setDirty,
      setActiveId,
      setPinnedId,
      setInspectedVarOverride,
    });

  const refreshFilesRef = useRef<() => Promise<void>>(async () => {});
  const refreshFilesProxy = () => refreshFilesRef.current();

  const lifecycle = useWorkerLifecycle({
    language: settings.language,
    isRunningAny,
    workspaceDir,
    showToast,
    refreshFiles: refreshFilesProxy,
    onResetSessionState: (clearInspectedOverride) => {
      setVars([]);
      setConnections([]);
      if (clearInspectedOverride) setInspectedVarOverride(null);
    },
    markExecutableCellsStale,
  });

  const docIO = useDocumentIO({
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
    setPeakRssMb: lifecycle.setPeakRssMb,
    setRailTab,
    setDrawerOpen,
    setWorker: lifecycle.setWorker,
    setEnvPyVersion: lifecycle.setEnvPyVersion,
    setEnvPrompt: lifecycle.setEnvPrompt,
    refreshFiles: refreshFilesProxy,
    onDocumentSaved: (path) => syncDiskMtimeRef.current(path),
    showToast,
  });

  const syncDiskMtimeRef = useRef<(path?: string | null) => void>(() => {});
  const externalWatch = useExternalFileWatch({
    docPath,
    onReloadFromDisk: docIO.reloadDocumentFromPath,
  });
  syncDiskMtimeRef.current = (path) => {
    void externalWatch.syncDiskMtime(path);
  };

  const exec = useCellExecution({
    cells,
    setCells,
    dependencies,
    setDependencies,
    docPath,
    setDirty,
    activeId,
    setActiveId,
    pinnedId,
    setPinnedId,
    sampleMode,
    settings,
    tablePage,
    setTablePage,
    setInspectedVarOverride,
    setRightMode,
    setInspectorTab,
    setIsRunningAny,
    refreshVars,
    markExecutableCellsStale,
    buildDocPayload: docIO.buildDocPayload,
    onDocumentSaved: (path) => syncDiskMtimeRef.current(path),
    showToast,
  });

  const wsFiles = useWorkspaceFiles({
    workspaceDir,
    drawerOpen,
    railTab,
    terminalOpen,
    language: settings.language,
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
    openDocumentFromPath: docIO.openDocumentFromPath,
    addCell: exec.addCell,
    updateCellContent: exec.updateCellContent,
    showToast,
  });
  refreshFilesRef.current = wsFiles.refreshFiles;

  useAppShortcuts({
    new: () => docIO.createBlankDocument(),
    open_folder: () => docIO.handleOpenFolder(),
    open_file: () => docIO.handleOpenFileDialog(),
    save: () => docIO.handleSave(false),
    save_as: () => docIO.handleSave(true),
    export_ipynb: () => docIO.handleExportIpynb(),
    export_html: () => docIO.handleExportHtml(),
    toggle_sidebar: () => setDrawerOpen((o) => !o),
    toggle_terminal: () => setTerminalOpen((o) => !o),
    close_tab: () => {
      if (activeTabId) closeTab(activeTabId);
    },
    view_code: () => setViewLayout("code"),
    view_both: () => setViewLayout("both"),
    view_result: () => setViewLayout("result"),
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ",") {
        e.preventDefault();
        setSettingsModalOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    saveSettings(settings);
    invoke("set_app_language", { lang: settings.language }).catch(() => {});
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.style.setProperty(
      "--editor-font-size",
      `${settings.editorFontSize}px`
    );
    document.documentElement.style.setProperty(
      "--editor-font-family",
      `'${settings.editorFontFamily}', 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`
    );
    document.documentElement.style.setProperty(
      "--editor-ligatures",
      settings.editorLigatures ? "normal" : "none"
    );
    document.documentElement.style.setProperty(
      "--terminal-font-family",
      `'${settings.terminalFontFamily}', 'JetBrains Mono', ui-monospace, Menlo, monospace`
    );
    document.documentElement.style.setProperty(
      "--terminal-font-size",
      `${settings.terminalFontSize}px`
    );
  }, [settings]);

  const runScriptFile = async (debugMode = false) => {
    if (!rawText.trim()) return;
    setIsRunningAny(true);
    try {
      const isSql = docPath?.toLowerCase().endsWith(".sql");
      const res = isSql
        ? await invoke<ExecutionResult>("run_sql", {
            sql: rawText,
            outVar: "sql_result",
            sampleLimit: sampleMode ? settings.sampleLimit : null,
            outputFormat: settings.sqlOutputFormat,
          })
        : await invoke<ExecutionResult>("run_python", {
            code: rawText,
            cellId: "__script__",
            debug: debugMode,
          });
      setScriptResult(res);
      await refreshVars();
    } catch (err) {
      setScriptResult({
        ok: false,
        kind: "empty",
        duration_ms: 0,
        stdout: "",
        stderr: "",
        error_type: "RuntimeError",
        error_msg: String(err),
      });
    } finally {
      setIsRunningAny(false);
    }
  };

  const toggleRailTab = (tab: RailTab) => {
    if (tab === "settings") {
      setSettingsModalOpen(true);
      return;
    }
    if (railTab === tab && drawerOpen) setDrawerOpen(false);
    else {
      setRailTab(tab);
      setDrawerOpen(true);
    }
  };

  const selectCell = (cellId: string) => {
    setActiveId(cellId);
    setInspectedVarOverride(null);
  };

  const inspectCellTable = (cellId: string) => {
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
  };

  const staleCount = useMemo(
    () =>
      cells.filter((c) => c.cell_type !== "md" && c.status === "stale").length,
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

  const inspectedCell = useMemo(
    () => cells.find((c) => c.id === (pinnedId ?? activeId)) ?? cells[0],
    [cells, pinnedId, activeId]
  );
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
        ? docPath.split("/").pop() ??
          translate(settings.language, "topbar.untitled")
        : translate(settings.language, "topbar.untitled");

  return (
    <I18nProvider lang={settings.language}>
      <div className="app-shell">
        <TopBar
          drawerOpen={drawerOpen}
          onToggleDrawer={() => setDrawerOpen((o) => !o)}
          docDisplayName={docDisplayName}
          dirty={dirty}
          hasDocument={cells.length > 0 || rawText.length > 0}
          viewMode={viewMode}
          canToggleViewMode={!isPlainTextOnlyFile(docPath)}
          onSwitchViewMode={(mode) => void docIO.switchViewMode(mode)}
          viewLayout={viewLayout}
          onChangeViewLayout={setViewLayout}
          isRunningAny={isRunningAny}
          staleCount={staleCount}
          onSave={() => void docIO.handleSave(false)}
          onRunAll={() => {
            if (viewMode === "script") void runScriptFile(false);
            else void exec.runAllCells();
          }}
          onRunStale={() => void exec.runStaleCells()}
          onStop={() => invoke("cancel_execution").catch(() => {})}
          onRestartWorker={lifecycle.handleRestartWorker}
          onOpenSettings={() => setSettingsModalOpen(true)}
        />

        {toast && <div className="toast-bar">{toast}</div>}

        <div className="workspace">
          <IconRail
            drawerOpen={drawerOpen}
            railTab={railTab}
            terminalOpen={terminalOpen}
            debugPaused={Boolean(dbg.debugPaused)}
            breakpointCount={totalBreakpoints}
            onToggleRailTab={toggleRailTab}
            onRefreshFiles={wsFiles.refreshFiles}
            onRefreshVars={refreshVars}
            onRefreshConnections={refreshConnections}
            onToggleTerminal={() => setTerminalOpen((o) => !o)}
          />

          {drawerOpen && (
            <>
              <aside className="drawer" style={{ width: panes.drawerWidth }}>
                {railTab === "files" && (
                  <FilesDrawer
                    workspaceDir={workspaceDir}
                    files={files}
                    docPath={docPath}
                    onOpenFolder={docIO.handleOpenFolder}
                    onRefreshFiles={wsFiles.refreshFiles}
                    onOpenFileDialog={docIO.handleOpenFileDialog}
                    onNewDocument={docIO.createBlankDocument}
                    onLoadDatasetDialog={wsFiles.handleLoadDatasetDialog}
                    onCreateFile={wsFiles.handleCreateWorkspaceFile}
                    onRenameFile={wsFiles.handleRenameWorkspaceFile}
                    onDeleteFile={wsFiles.handleDeleteWorkspaceFile}
                    onOpenDocumentFromPath={docIO.openDocumentFromPath}
                    onAddCell={exec.addCell}
                    onShowToast={showToast}
                  />
                )}
                {railTab === "vars" && (
                  <VarsDrawer
                    vars={vars}
                    onInspectTabularVar={(varName) =>
                      exec.loadTablePage(varName, 0, null, "asc")
                    }
                  />
                )}
                {railTab === "connections" && (
                  <ConnectionsDrawer
                    connections={connections}
                    onRefreshConnections={refreshConnections}
                    onAddCell={exec.addCell}
                    onShowToast={showToast}
                  />
                )}
                {railTab === "debug" && (
                  <DebugDrawer
                    cells={cells}
                    paused={dbg.debugPaused}
                    evalResult={dbg.evalResult}
                    breakpointsByCell={dbg.breakpointsByCell}
                    onCommand={dbg.sendDebugCommand}
                    onToggleBreakpoint={dbg.toggleBreakpoint}
                    onClearAllBreakpoints={dbg.clearAllBreakpoints}
                    onSelectCell={selectCell}
                  />
                )}
                {railTab === "packages" && (
                  <PackagesDrawer
                    dependencies={dependencies}
                    pkgBusy={exec.pkgBusy}
                    onInstallPackage={exec.handleInstallPkg}
                  />
                )}
                {railTab === "outline" && (
                  <OutlineDrawer
                    cells={cells}
                    activeId={activeId}
                    onSelectCell={selectCell}
                  />
                )}
                {railTab === "settings" && (
                  <SettingsDrawer
                    settings={settings}
                    onUpdateSettings={setSettings}
                    worker={lifecycle.worker}
                    workspaceDir={workspaceDir}
                    envPyVersion={lifecycle.envPyVersion}
                    envBusy={lifecycle.envBusy}
                    aiClis={aiClis}
                    onRefreshAiClis={refreshAiClis}
                    onChangeEnvPyVersion={lifecycle.setEnvPyVersion}
                    onInitProjectEnv={lifecycle.handleInitProjectEnv}
                    onUseBaseEnv={lifecycle.handleUseBaseEnv}
                  />
                )}
              </aside>
              <div
                className="resize-handle"
                title={translate(settings.language, "app.resizeDrawer")}
                onMouseDown={panes.startDrawerResize}
                onDoubleClick={() => panes.setDrawerWidth(235)}
              />
            </>
          )}

          <div className="main-stage">
            <TabBar
              tabs={tabs}
              activeTabId={activeTabId}
              onSelectTab={selectTab}
              onCloseTab={closeTab}
              onNewTab={docIO.createBlankDocument}
            />
            {lifecycle.uvMissing && (
              <div className="external-change-banner uv-bootstrap-banner" role="alert">
                <span className="external-change-text">
                  {translate(settings.language, "banner.uvMissing")}
                </span>
                <div className="external-change-actions">
                  <button
                    className="btn primary"
                    disabled={lifecycle.uvInstalling}
                    onClick={() => void lifecycle.handleInstallUv()}
                  >
                    {translate(
                      settings.language,
                      lifecycle.uvInstalling
                        ? "banner.uvInstalling"
                        : "banner.installUv"
                    )}
                  </button>
                  <button
                    className="btn"
                    disabled={lifecycle.uvInstalling}
                    onClick={lifecycle.dismissUvBanner}
                  >
                    {translate(settings.language, "banner.dismiss")}
                  </button>
                </div>
              </div>
            )}
            {externalWatch.externalChange && (
              <div className="external-change-banner" role="status">
                <span className="external-change-text">
                  {translate(
                    settings.language,
                    dirty
                      ? "banner.externalChangeDirty"
                      : "banner.externalChangeClean",
                    {
                      name:
                        externalWatch.externalChange.path
                          .split(/[\\/]/)
                          .pop() ?? externalWatch.externalChange.path,
                    }
                  )}
                </span>
                <div className="external-change-actions">
                  <button
                    className="btn primary"
                    onClick={() => void externalWatch.reloadExternalChange()}
                  >
                    {translate(settings.language, "banner.reloadFromDisk")}
                  </button>
                  <button
                    className="btn"
                    onClick={externalWatch.dismissExternalChange}
                  >
                    {translate(settings.language, "banner.keepMine")}
                  </button>
                </div>
              </div>
            )}
            {dbg.debugPaused && (
              <DebugBar
                paused={dbg.debugPaused}
                onCommand={dbg.sendDebugCommand}
                onOpenDebugDrawer={handleDebugPaused}
              />
            )}
            {cells.length === 0 && rawText.length === 0 ? (
              <WelcomeScreen
                onOpenFolder={docIO.handleOpenFolder}
                onOpenFileDialog={docIO.handleOpenFileDialog}
                onCreateBlankDocument={docIO.createBlankDocument}
              />
            ) : viewMode === "script" ? (
              <ScriptEditorPane
                docPath={docPath}
                rawText={rawText}
                settings={settings}
                aiEnabled={aiEnabled}
                sqlSchema={sqlSchema}
                workspaceFileNames={workspaceFileNames}
                breakpoints={dbg.breakpointsByCell["__script__"] ?? []}
                debugPaused={dbg.debugPaused}
                scriptResult={scriptResult}
                isRunning={isRunningAny}
                onChangeText={(next) => {
                  setRawText(next);
                  setDirty(true);
                }}
                onRunScript={(debugMode) => {
                  if (debugMode) {
                    setRailTab("debug");
                    setDrawerOpen(true);
                  }
                  void runScriptFile(Boolean(debugMode));
                }}
                onToggleBreakpoint={(ln) =>
                  dbg.toggleBreakpoint("__script__", ln)
                }
              />
            ) : (
              <div className="panes-area">
                {viewLayout !== "result" && (
                  <CellsColumn
                    cells={cells}
                    activeId={activeId}
                    viewLayout={viewLayout}
                    splitPct={panes.splitPct}
                    sqlSchema={sqlSchema}
                    workspaceFileNames={workspaceFileNames}
                    settings={settings}
                    aiEnabled={aiEnabled}
                    pkgBusy={exec.pkgBusy}
                    onSelectCell={selectCell}
                    onFocusCell={setActiveId}
                    onEditMarkdown={exec.setCellEditingMd}
                    onUpdateCellContent={exec.updateCellContent}
                    onUpdateOutVar={exec.updateCellOutVar}
                    onToggleConsole={exec.toggleCellConsole}
                    onToggleStats={exec.toggleCellStats}
                    onRunCell={(cellId, advanceAfter) =>
                      exec.runCell(cellId, undefined, advanceAfter)
                    }
                    onDebugCell={(cellId) => {
                      setRailTab("debug");
                      setDrawerOpen(true);
                      void exec.runCell(cellId, undefined, false, false, true);
                    }}
                    onCycleCellType={exec.cycleCellType}
                    onMoveCell={exec.moveCell}
                    onDuplicateCell={exec.duplicateCell}
                    onDeleteCell={exec.deleteCell}
                    onAddCell={(cellType, insertAt) =>
                      exec.addCell(cellType, insertAt)
                    }
                    onQuickInstall={exec.handleQuickInstall}
                    onInsertFilePath={wsFiles.handleInsertFilePath}
                    breakpointsByCell={dbg.breakpointsByCell}
                    debugPaused={dbg.debugPaused}
                    onToggleBreakpoint={dbg.toggleBreakpoint}
                  />
                )}

                {viewLayout === "both" && (
                  <div
                    className="resize-handle"
                    title={translate(settings.language, "app.resizeSplit")}
                    onMouseDown={panes.startSplitResize}
                    onDoubleClick={() => panes.setSplitPct(50)}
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
                    worker={lifecycle.worker}
                    pkgBusy={exec.pkgBusy}
                    onChangeRightMode={setRightMode}
                    onChangeInspectorTab={setInspectorTab}
                    onTogglePin={() =>
                      setPinnedId((p) => (p ? null : inspectedCell?.id ?? null))
                    }
                    onClearPin={() => setPinnedId(null)}
                    onSelectCell={setActiveId}
                    onChangePreviewRowLimit={setPreviewRowLimit}
                    onInspectCellTable={inspectCellTable}
                    onRunCell={(cellId, sampleOverride) =>
                      exec.runCell(cellId, sampleOverride)
                    }
                    onRunFullCell={(cellId) => {
                      setSampleMode(false);
                      exec.runCell(cellId, false);
                    }}
                    onQuickInstall={exec.handleQuickInstall}
                    onOpenLightbox={setLightboxImg}
                    onSortColumn={exec.handleSortColumn}
                    onLoadTablePage={exec.loadTablePage}
                  />
                )}
              </div>
            )}

            <TerminalPanel
              visible={terminalOpen}
              height={panes.terminalHeight}
              workspaceDir={workspaceDir}
              theme={settings.theme}
              fontFamily={settings.terminalFontFamily}
              fontSize={settings.terminalFontSize}
              aiLaunchLabel={terminalAiLauncher?.label ?? null}
              aiLaunchCmd={terminalAiLauncher?.cmd ?? null}
              onResizeStart={panes.startTerminalResize}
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
          worker={lifecycle.worker}
          runElapsedSec={lifecycle.runElapsedSec}
          peakRssMb={lifecycle.peakRssMb}
          metricsHistory={lifecycle.metricsHistory}
          switchingPy={lifecycle.switchingPy}
          onCancelExecution={() => invoke("cancel_execution").catch(() => {})}
          onRunStaleCells={exec.runStaleCells}
          onToggleSampleMode={() => setSampleMode((s) => !s)}
          onResetWorkerMemory={lifecycle.handleResetWorkerMemory}
          onForceKillWorker={lifecycle.handleForceKillWorker}
          onSwitchPythonVersion={lifecycle.handleSwitchPythonVersion}
          onRestartWorker={lifecycle.handleRestartWorker}
        />

        <EnvSetupModal
          envPrompt={lifecycle.envPrompt}
          envBusy={lifecycle.envBusy}
          envPyVersion={lifecycle.envPyVersion}
          onChangeEnvPyVersion={lifecycle.setEnvPyVersion}
          onClose={() => lifecycle.setEnvPrompt(null)}
          onUseBaseEnv={lifecycle.handleUseBaseEnv}
          onBootstrapExistingVenv={lifecycle.handleBootstrapExistingVenv}
          onInitProjectEnv={lifecycle.handleInitProjectEnv}
        />

        <LightboxModal
          imageBase64={lightboxImg}
          onClose={() => setLightboxImg(null)}
        />

        <SettingsModal
          open={settingsModalOpen}
          onClose={() => setSettingsModalOpen(false)}
          settings={settings}
          onUpdateSettings={setSettings}
          worker={lifecycle.worker}
          workspaceDir={workspaceDir}
          envPyVersion={lifecycle.envPyVersion}
          envBusy={lifecycle.envBusy}
          aiClis={aiClis}
          onRefreshAiClis={refreshAiClis}
          onChangeEnvPyVersion={lifecycle.setEnvPyVersion}
          onInitProjectEnv={lifecycle.handleInitProjectEnv}
          onUseBaseEnv={lifecycle.handleUseBaseEnv}
        />
      </div>
    </I18nProvider>
  );
}
export default App;
