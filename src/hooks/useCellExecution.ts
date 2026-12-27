import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { computeCellHash, createEmptyCell, isCellStale } from "../lib/cells";
import { translate } from "../lib/i18n";
import type {
  AppSettings,
  CellModel,
  CellType,
  DocumentFilePayload,
  ExecutionResult,
  InspectorTab,
  RightMode,
  TablePageState,
} from "../types";

interface UseCellExecutionOptions {
  cells: CellModel[];
  setCells: React.Dispatch<React.SetStateAction<CellModel[]>>;
  dependencies: string[];
  setDependencies: React.Dispatch<React.SetStateAction<string[]>>;
  docPath: string | null;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  activeId: string;
  setActiveId: React.Dispatch<React.SetStateAction<string>>;
  pinnedId: string | null;
  setPinnedId: React.Dispatch<React.SetStateAction<string | null>>;
  sampleMode: boolean;
  settings: AppSettings;
  tablePage: TablePageState;
  setTablePage: React.Dispatch<React.SetStateAction<TablePageState>>;
  setInspectedVarOverride: React.Dispatch<
    React.SetStateAction<ExecutionResult | null>
  >;
  setRightMode: React.Dispatch<React.SetStateAction<RightMode>>;
  setInspectorTab: React.Dispatch<React.SetStateAction<InspectorTab>>;
  setIsRunningAny: React.Dispatch<React.SetStateAction<boolean>>;
  refreshVars: () => Promise<void>;
  markExecutableCellsStale: () => void;
  buildDocPayload: () => DocumentFilePayload;
  onDocumentSaved?: (path: string) => void;
  showToast: (msg: string) => void;
}

export function useCellExecution({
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
  buildDocPayload,
  onDocumentSaved,
  showToast,
}: UseCellExecutionOptions) {
  const [pkgBusy, setPkgBusy] = useState<string | null>(null);

  // Live stdout/stderr streaming while a Python cell is executing
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | null = null;
    listen<{ stream: "stdout" | "stderr"; text: string; cell_id?: string }>(
      "worker-output",
      (ev) => {
        if (cancelled) return;
        const { stream, text, cell_id } = ev.payload;
        if (!text || !cell_id) return;
        setCells((prev) =>
          prev.map((c) => {
            if (c.id !== cell_id) return c;
            const prevRes: ExecutionResult = c.result ?? {
              ok: true,
              kind: "empty",
              duration_ms: 0,
              stdout: "",
              stderr: "",
            };
            const nextStdout =
              stream === "stdout" ? (prevRes.stdout ?? "") + text : prevRes.stdout ?? "";
            const nextStderr =
              stream === "stderr" ? (prevRes.stderr ?? "") + text : prevRes.stderr ?? "";
            return {
              ...c,
              consoleExpanded: true,
              result: {
                ...prevRes,
                stdout: nextStdout,
                stderr: nextStderr,
              },
            };
          })
        );
      }
    )
      .then((u) => {
        if (cancelled) u();
        else unlisten = u;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [setCells]);

  const executeSingleCell = async (
    target: CellModel,
    useSample: boolean,
    debugMode = false
  ): Promise<boolean> => {
    const runHash = computeCellHash(target, useSample, settings);
    setCells((prev) =>
      prev.map((c) =>
        c.id === target.id
          ? {
              ...c,
              status: "running",
              result: {
                ok: true,
                kind: "empty",
                duration_ms: 0,
                stdout: "",
                stderr: "",
              },
            }
          : c
      )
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
          cellId: target.id,
          debug: debugMode,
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
    forceUpstream = false,
    debugMode = false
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
      await executeSingleCell(target, useSample, debugMode);
      await refreshVars();
      if (settings.autoSaveOnRun && docPath) {
        await invoke("save_document", {
          path: docPath,
          doc: buildDocPayload(),
        }).catch(() => {});
        setDirty(false);
        onDocumentSaved?.(docPath);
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

  const runAllCells = async () => {
    setIsRunningAny(true);
    try {
      for (const cell of cells) {
        if (cell.cell_type === "md") continue;
        const ok = await executeSingleCell(cell, sampleMode);
        if (!ok) break;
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
        i >= Math.min(idx, target) &&
        c.cell_type !== "md" &&
        c.status === "fresh"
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
        const nextType =
          order[(order.indexOf(c.cell_type) + 1) % order.length];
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

  const setCellEditingMd = (cellId: string, editing: boolean) =>
    setCells((prev) =>
      prev.map((c) => (c.id === cellId ? { ...c, editingMd: editing } : c))
    );

  const updateCellOutVar = (cellId: string, outVar: string) => {
    setDirty(true);
    setCells((prev) =>
      prev.map((c) =>
        c.id === cellId ? { ...c, out_var: outVar, status: "stale" } : c
      )
    );
  };

  const toggleCellConsole = (cellId: string) =>
    setCells((prev) =>
      prev.map((c) =>
        c.id === cellId ? { ...c, consoleExpanded: !c.consoleExpanded } : c
      )
    );

  const toggleCellStats = (cellId: string) =>
    setCells((prev) =>
      prev.map((c) =>
        c.id === cellId ? { ...c, statsExpanded: !c.statsExpanded } : c
      )
    );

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
    showToast(
      translate(settings.language, "toast.installingPkg", { pkg: pkgName })
    );
    try {
      await invoke<string>("install_package", { package: pkgName });
      if (!dependencies.includes(pkgName)) {
        setDependencies((prev) => [...prev, pkgName]);
        setDirty(true);
      }
      markExecutableCellsStale();
      showToast(
        translate(settings.language, "toast.installedRerunning", {
          pkg: pkgName,
        })
      );
      await runCell(cellId, undefined, false, true);
    } catch (e) {
      showToast(
        translate(settings.language, "toast.installError", {
          pkg: pkgName,
          err: String(e),
        })
      );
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
      showToast(
        translate(settings.language, "toast.paginateError", {
          name: varName,
          err: String(err),
        })
      );
    }
  };

  const handleSortColumn = (varName: string, colName: string) => {
    const nextDir: "asc" | "desc" =
      tablePage.sortBy === colName && tablePage.sortDir === "asc"
        ? "desc"
        : "asc";
    loadTablePage(varName, 0, colName, nextDir);
  };

  return {
    pkgBusy,
    executeSingleCell,
    runCell,
    runStaleCells,
    runAllCells,
    addCell,
    deleteCell,
    moveCell,
    duplicateCell,
    cycleCellType,
    updateCellContent,
    setCellEditingMd,
    updateCellOutVar,
    toggleCellConsole,
    toggleCellStats,
    handleInstallPkg,
    handleQuickInstall,
    loadTablePage,
    handleSortColumn,
  };
}
