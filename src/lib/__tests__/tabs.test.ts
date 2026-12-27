import { describe, expect, it } from "vitest";
import {
  closeTabAndPickNext,
  createDocumentTab,
  detectDefaultViewMode,
  findTabByPath,
  isPlainTextOnlyFile,
  tabTitleFromPath,
  updateTabSnapshot,
} from "../tabs";
import type { CellModel } from "../../types";

const sampleCells: CellModel[] = [
  { id: "c1", cell_type: "py", content: "x = 1", status: "stale" },
];

describe("tabs pure helpers", () => {
  it("derives clean tab titles from paths or null", () => {
    expect(tabTitleFromPath(null)).toBe("untitled.py");
    expect(tabTitleFromPath("/Users/fran/proyecto/clase_05.py")).toBe("clase_05.py");
  });

  it("finds existing tab by exact .py or imported .ipynb path", () => {
    const t1 = createDocumentTab({
      id: "t1",
      docPath: "/proj/clase_05.py",
      cells: sampleCells,
      dependencies: ["pandas"],
      dirty: false,
    });
    expect(findTabByPath([t1], "/proj/clase_05.py")?.id).toBe("t1");
    expect(findTabByPath([t1], "/proj/clase_05.ipynb")?.id).toBe("t1");
    expect(findTabByPath([t1], "/proj/otra.py")).toBeUndefined();
  });

  it("updates tab snapshot and recalculates title when docPath changes", () => {
    const t1 = createDocumentTab({
      id: "t1",
      docPath: null,
      cells: sampleCells,
      dependencies: [],
      dirty: true,
    });
    const updated = updateTabSnapshot([t1], "t1", {
      docPath: "/proj/analisis.py",
      dirty: false,
    });
    expect(updated[0].title).toBe("analisis.py");
    expect(updated[0].dirty).toBe(false);
  });

  it("closes active tab and picks adjacent neighbor or null when empty", () => {
    const t1 = createDocumentTab({
      id: "t1",
      docPath: "/a.py",
      cells: sampleCells,
      dependencies: [],
      dirty: false,
    });
    const t2 = createDocumentTab({
      id: "t2",
      docPath: "/b.py",
      cells: sampleCells,
      dependencies: [],
      dirty: false,
    });
    const t3 = createDocumentTab({
      id: "t3",
      docPath: "/c.py",
      cells: sampleCells,
      dependencies: [],
      dirty: false,
    });

    // Closing middle active tab selects right neighbor (t3)
    const r1 = closeTabAndPickNext([t1, t2, t3], "t2", "t2");
    expect(r1.nextTabs.map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(r1.nextActiveTab?.id).toBe("t3");

    // Closing last active tab selects left neighbor (t1)
    const r2 = closeTabAndPickNext(r1.nextTabs, "t3", "t3");
    expect(r2.nextActiveTab?.id).toBe("t1");

    // Closing non-active tab keeps current active tab
    const r3 = closeTabAndPickNext([t1, t2], "t1", "t2");
    expect(r3.nextActiveTab?.id).toBe("t1");

    // Closing final remaining tab returns null
    const r4 = closeTabAndPickNext([t1], "t1", "t1");
    expect(r4.nextTabs).toEqual([]);
    expect(r4.nextActiveTab).toBeNull();
  });

  it("detects plain text / script-only files vs notebook-capable files", () => {
    expect(isPlainTextOnlyFile("/proj/config.toml")).toBe(true);
    expect(isPlainTextOnlyFile("/proj/query.sql")).toBe(true);
    expect(isPlainTextOnlyFile("/proj/README.md")).toBe(true);
    expect(isPlainTextOnlyFile("/proj/data.json")).toBe(true);
    expect(isPlainTextOnlyFile("/proj/main.py")).toBe(false);
    expect(isPlainTextOnlyFile("/proj/notebook.ipynb")).toBe(false);
    expect(isPlainTextOnlyFile(null)).toBe(false);
  });

  it("picks default view mode from file type, cell markers, and user preference", () => {
    // Plain text non-Python files always open in script mode
    expect(detectDefaultViewMode("/proj/settings.toml", "a = 1", "cells")).toBe(
      "script"
    );
    // .ipynb always opens in cells mode
    expect(detectDefaultViewMode("/proj/nb.ipynb", "", "script")).toBe("cells");
    // .py with # %% markers opens in cells mode under auto
    expect(
      detectDefaultViewMode("/proj/analysis.py", "# %%\nx = 1\n", "auto")
    ).toBe("cells");
    // Plain .py without cell markers opens in script mode under auto
    expect(
      detectDefaultViewMode("/proj/config.py", "DEBUG = True\n", "auto")
    ).toBe("script");
    // Explicit user preference overrides auto for .py files
    expect(
      detectDefaultViewMode("/proj/config.py", "DEBUG = True\n", "cells")
    ).toBe("cells");
    expect(
      detectDefaultViewMode("/proj/analysis.py", "# %%\nx = 1\n", "script")
    ).toBe("script");
  });
});
