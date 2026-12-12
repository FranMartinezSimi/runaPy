import { describe, expect, it } from "vitest";
import {
  computeCellHash,
  createBlankDocumentCells,
  createEmptyCell,
  formatBytes,
  getImages,
  isCellStale,
} from "../cells";
import { DEFAULT_SETTINGS } from "../settings";
import type { CellModel, ExecutionResult } from "../../types";

describe("cells helpers", () => {
  it("computes deterministic hashes that react to content, out_var, and settings", () => {
    const cell: CellModel = {
      id: "c1",
      cell_type: "sql",
      out_var: "df_a",
      content: "SELECT 1",
      status: "fresh",
    };

    const h1 = computeCellHash(cell, true, DEFAULT_SETTINGS);
    const h2 = computeCellHash(cell, true, DEFAULT_SETTINGS);
    expect(h1).toBe(h2);

    expect(
      computeCellHash({ ...cell, content: "SELECT 2" }, true, DEFAULT_SETTINGS)
    ).not.toBe(h1);
    expect(
      computeCellHash({ ...cell, out_var: "df_b" }, true, DEFAULT_SETTINGS)
    ).not.toBe(h1);
    expect(
      computeCellHash(cell, false, DEFAULT_SETTINGS)
    ).not.toBe(h1);
    expect(
      computeCellHash(cell, true, { ...DEFAULT_SETTINGS, sqlOutputFormat: "polars" })
    ).not.toBe(h1);
  });

  it("ignores sampleLimit changes when sampleMode is disabled", () => {
    const cell: CellModel = {
      id: "c1",
      cell_type: "sql",
      content: "SELECT * FROM t",
      status: "fresh",
    };
    const hA = computeCellHash(cell, false, { ...DEFAULT_SETTINGS, sampleLimit: 1000 });
    const hB = computeCellHash(cell, false, { ...DEFAULT_SETTINGS, sampleLimit: 25000 });
    expect(hA).toBe(hB);
  });

  it("detects stale vs fresh cells accurately", () => {
    const mdCell: CellModel = {
      id: "m1",
      cell_type: "md",
      content: "# Título",
      status: "stale",
    };
    expect(isCellStale(mdCell, true, DEFAULT_SETTINGS)).toBe(false);

    const pyCell: CellModel = {
      id: "p1",
      cell_type: "py",
      content: "x = 1",
      status: "fresh",
    };
    const hash = computeCellHash(pyCell, true, DEFAULT_SETTINGS);
    expect(
      isCellStale({ ...pyCell, lastRunHash: hash }, true, DEFAULT_SETTINGS)
    ).toBe(false);
    expect(
      isCellStale({ ...pyCell, content: "x = 2", lastRunHash: hash }, true, DEFAULT_SETTINGS)
    ).toBe(true);
    expect(
      isCellStale({ ...pyCell, status: "stale", lastRunHash: hash }, true, DEFAULT_SETTINGS)
    ).toBe(true);
    expect(
      isCellStale({ ...pyCell, status: "idle" }, true, DEFAULT_SETTINGS)
    ).toBe(true);
  });

  it("creates empty cells with appropriate defaults per cell type", () => {
    const py = createEmptyCell("py", { id: "p1" });
    expect(py).toEqual({
      id: "p1",
      cell_type: "py",
      out_var: undefined,
      content: "",
      status: "stale",
      editingMd: false,
    });

    const sql = createEmptyCell("sql", { id: "s1", cellCount: 3 });
    expect(sql).toMatchObject({
      id: "s1",
      cell_type: "sql",
      out_var: "table_4",
      content: "SELECT 1",
      status: "stale",
      editingMd: false,
    });

    const md = createEmptyCell("md", { id: "m1" });
    expect(md).toMatchObject({
      id: "m1",
      cell_type: "md",
      status: "fresh",
      editingMd: true,
    });
  });

  it("creates blank document starter cells", () => {
    const blank = createBlankDocumentCells();
    expect(blank).toHaveLength(2);
    expect(blank[0]).toMatchObject({ id: "c1", cell_type: "md", status: "fresh", editingMd: false });
    expect(blank[1]).toMatchObject({ id: "c2", cell_type: "py", status: "idle", content: "" });
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });

  it("extracts images from ExecutionResult preferring images_png_base64", () => {
    expect(getImages(undefined)).toEqual([]);
    const base: ExecutionResult = {
      ok: true,
      kind: "image",
      duration_ms: 10,
      stdout: "",
      stderr: "",
    };
    expect(getImages(base)).toEqual([]);
    expect(getImages({ ...base, image_png_base64: "img1" })).toEqual(["img1"]);
    expect(
      getImages({
        ...base,
        image_png_base64: "legacy",
        images_png_base64: ["a", "b"],
      })
    ).toEqual(["a", "b"]);
  });
});
