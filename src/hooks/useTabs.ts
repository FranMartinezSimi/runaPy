import { useEffect, useState } from "react";
import { closeTabAndPickNext, updateTabSnapshot } from "../lib/tabs";
import type { CellModel, DocumentTab, ExecutionResult } from "../types";

interface UseTabsOptions {
  cells: CellModel[];
  dependencies: string[];
  docPath: string | null;
  dirty: boolean;
  activeId: string;
  pinnedId: string | null;
  setCells: React.Dispatch<React.SetStateAction<CellModel[]>>;
  setDependencies: React.Dispatch<React.SetStateAction<string[]>>;
  setDocPath: React.Dispatch<React.SetStateAction<string | null>>;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveId: React.Dispatch<React.SetStateAction<string>>;
  setPinnedId: React.Dispatch<React.SetStateAction<string | null>>;
  setInspectedVarOverride: React.Dispatch<
    React.SetStateAction<ExecutionResult | null>
  >;
}

export function useTabs({
  cells,
  dependencies,
  docPath,
  dirty,
  activeId,
  pinnedId,
  setCells,
  setDependencies,
  setDocPath,
  setDirty,
  setActiveId,
  setPinnedId,
  setInspectedVarOverride,
}: UseTabsOptions) {
  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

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
    const { nextTabs, nextActiveTab } = closeTabAndPickNext(
      tabs,
      activeTabId,
      tabId
    );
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

  return {
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    selectTab,
    closeTab,
  };
}
