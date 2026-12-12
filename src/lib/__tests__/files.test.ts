import { describe, expect, it } from "vitest";
import {
  buildDatasetVarHint,
  compareFileNamesNatural,
  getFileBaseName,
  groupWorkspaceFiles,
  isPathInsideDir,
  sortWorkspaceFilesNatural,
} from "../files";
import type { WorkspaceFile } from "../../types";

function makeFile(
  name: string,
  category: WorkspaceFile["category"],
  size_bytes = 1024
): WorkspaceFile {
  return {
    name,
    path: `/project/${name}`,
    category,
    size_bytes,
  };
}

describe("files helpers", () => {
  it("sorts filenames with natural numeric ordering (1_, 2_, 10_)", () => {
    const input = [
      makeFile("10_modelo.py", "document"),
      makeFile("2_limpieza.py", "document"),
      makeFile("1_carga.py", "document"),
      makeFile("11_reporte.py", "document"),
    ];

    const sorted = sortWorkspaceFilesNatural(input);
    expect(sorted.map((f) => f.name)).toEqual([
      "1_carga.py",
      "2_limpieza.py",
      "10_modelo.py",
      "11_reporte.py",
    ]);
    // Ensure input array is not mutated
    expect(input[0].name).toBe("10_modelo.py");
  });

  it("compares natural filenames consistently", () => {
    expect(compareFileNamesNatural("part_2.csv", "part_10.csv")).toBeLessThan(0);
    expect(compareFileNamesNatural("part_10.csv", "part_2.csv")).toBeGreaterThan(0);
  });

  it("groups files into DATASETS, DOCUMENTOS, EXPORTADOS and ignores 'other'", () => {
    const files: WorkspaceFile[] = [
      makeFile("10_ventas.csv", "dataset"),
      makeFile("2_ventas.csv", "dataset"),
      makeFile("analisis.py", "document"),
      makeFile("informe.html", "export"),
      makeFile("README.md", "other"),
    ];

    const groups = groupWorkspaceFiles(files);
    expect(groups.map((g) => ({ category: g.category, label: g.label }))).toEqual([
      { category: "dataset", label: "DATASETS" },
      { category: "document", label: "DOCUMENTOS" },
      { category: "export", label: "EXPORTADOS" },
    ]);
    expect(groups[0].files.map((f) => f.name)).toEqual([
      "2_ventas.csv",
      "10_ventas.csv",
    ]);
    expect(groups[1].files.map((f) => f.name)).toEqual(["analisis.py"]);
    expect(groups[2].files.map((f) => f.name)).toEqual(["informe.html"]);
  });

  it("returns empty arrays for categories without files", () => {
    const groups = groupWorkspaceFiles([]);
    expect(groups).toHaveLength(3);
    expect(groups.every((g) => g.files.length === 0)).toBe(true);
  });

  it("builds valid SQL/Python variable hints from dataset filenames and nested paths", () => {
    expect(buildDatasetVarHint("ventas-2026 Q1.parquet")).toBe("ventas_2026_Q1");
    expect(buildDatasetVarHint("clientes.csv")).toBe("clientes");
    expect(buildDatasetVarHint("datasets/creditcard.csv")).toBe("creditcard");
    expect(buildDatasetVarHint("data\\raw\\sales-2026.parquet")).toBe("sales_2026");
  });

  it("extracts basenames and detects paths inside workspace across Unix and Windows", () => {
    expect(getFileBaseName("datasets/creditcard.csv")).toBe("creditcard.csv");
    expect(getFileBaseName("C:\\Users\\dev\\proj\\config.py")).toBe("config.py");

    expect(isPathInsideDir("/proj/src/config.py", "/proj")).toBe(true);
    expect(isPathInsideDir("/proj/src/config.py", "/proj/")).toBe(true);
    expect(isPathInsideDir("/proj2/config.py", "/proj")).toBe(false);
    expect(isPathInsideDir("C:\\proj\\datasets\\a.csv", "C:\\proj")).toBe(true);
    expect(isPathInsideDir("C:\\other\\a.csv", "C:\\proj")).toBe(false);
  });
});
