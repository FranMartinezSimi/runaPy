import type { CellModel, DocumentTab } from "../types";

export function tabTitleFromPath(docPath: string | null): string {
  if (!docPath) return "sin_titulo.py";
  const parts = docPath.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || "sin_titulo.py";
}

export function createDocumentTab(params: {
  id?: string;
  docPath: string | null;
  cells: CellModel[];
  dependencies: string[];
  dirty: boolean;
  activeId?: string;
  pinnedId?: string | null;
}): DocumentTab {
  return {
    id: params.id ?? `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    docPath: params.docPath,
    title: tabTitleFromPath(params.docPath),
    cells: params.cells,
    dependencies: params.dependencies,
    dirty: params.dirty,
    activeId: params.activeId ?? params.cells[0]?.id ?? "",
    pinnedId: params.pinnedId ?? null,
  };
}

export function findTabByPath(
  tabs: DocumentTab[],
  targetPath: string
): DocumentTab | undefined {
  const norm = targetPath.replace(/\.ipynb$/i, ".py");
  return tabs.find(
    (t) => t.docPath === targetPath || (t.docPath !== null && t.docPath === norm)
  );
}

export function updateTabSnapshot(
  tabs: DocumentTab[],
  tabId: string,
  patch: Partial<Omit<DocumentTab, "id">>
): DocumentTab[] {
  return tabs.map((t) => {
    if (t.id !== tabId) return t;
    const nextPath = patch.docPath !== undefined ? patch.docPath : t.docPath;
    return {
      ...t,
      ...patch,
      title: patch.title ?? tabTitleFromPath(nextPath),
    };
  });
}

export function closeTabAndPickNext(
  tabs: DocumentTab[],
  activeTabId: string | null,
  closingId: string
): { nextTabs: DocumentTab[]; nextActiveTab: DocumentTab | null } {
  const idx = tabs.findIndex((t) => t.id === closingId);
  if (idx === -1) {
    return {
      nextTabs: tabs,
      nextActiveTab: tabs.find((t) => t.id === activeTabId) ?? null,
    };
  }

  const nextTabs = tabs.filter((t) => t.id !== closingId);
  if (nextTabs.length === 0) {
    return { nextTabs: [], nextActiveTab: null };
  }

  if (activeTabId !== closingId) {
    return {
      nextTabs,
      nextActiveTab: nextTabs.find((t) => t.id === activeTabId) ?? nextTabs[0],
    };
  }

  // Pick neighbor to the left if closing last tab, otherwise same index
  const pickIdx = Math.min(idx, nextTabs.length - 1);
  return { nextTabs, nextActiveTab: nextTabs[pickIdx] };
}
