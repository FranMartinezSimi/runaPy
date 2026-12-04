import { describe, expect, it } from "vitest";
import {
  closeTabAndPickNext,
  createDocumentTab,
  findTabByPath,
  tabTitleFromPath,
  updateTabSnapshot,
} from "../tabs";
import type { CellModel } from "../../types";

const sampleCells: CellModel[] = [
  { id: "c1", cell_type: "py", content: "x = 1", status: "stale" },
];

describe("tabs pure helpers", () => {
  it("derives clean tab titles from paths or null", () => {
    expect(tabTitleFromPath(null)).toBe("sin_titulo.py");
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
});
