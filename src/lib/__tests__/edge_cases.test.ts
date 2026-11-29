import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOutlineItems } from "../outline";
import { extractMissingPackage, resolvePypiPackage } from "../pypi";
import {
  compareFileNamesNatural,
  groupWorkspaceFiles,
  sortWorkspaceFilesNatural,
} from "../files";
import { computeCellHash, formatBytes, getImages } from "../cells";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  SETTINGS_KEY,
} from "../settings";
import type { CellModel, ExecutionResult, WorkspaceFile } from "../../types";

function makeCell(
  overrides: Partial<CellModel> & Pick<CellModel, "cell_type" | "content">
): CellModel {
  return {
    id: overrides.id ?? "c1",
    cell_type: overrides.cell_type,
    content: overrides.content,
    out_var: overrides.out_var,
    status: overrides.status ?? "fresh",
  };
}

function makeExecResult(
  overrides: Partial<ExecutionResult> = {}
): ExecutionResult {
  return {
    ok: false,
    kind: "empty",
    duration_ms: 1,
    stdout: "",
    stderr: "",
    ...overrides,
  };
}

function makeFile(
  name: string,
  category: WorkspaceFile["category"],
  size_bytes = 256
): WorkspaceFile {
  return {
    name,
    path: `/workspace/${name}`,
    category,
    size_bytes,
  };
}

describe("edge cases: outline.ts", () => {
  it("strips markdown links, bold, and inline backticks in headings", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "h1",
        cell_type: "md",
        content: "# Ver [Doc](https://a.com) y [Guía](https://a.com/x_y#sec)",
      }),
      makeCell({
        id: "h2",
        cell_type: "md",
        content: "## **Modelo** `v2`",
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items[0]).toMatchObject({
      label: "Ver Doc y Guía",
      isHeading: true,
      isProse: false,
      indentLevel: 0,
      badge: null,
    });
    expect(items[1]).toMatchObject({
      label: "Modelo v2",
      isHeading: true,
      isProse: false,
      indentLevel: 1,
      badge: null,
    });
  });

  it("handles heading level jumps directly from # to ### and clamps child indent", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "md", content: "# Capítulo 1" }),
      makeCell({ id: "2", cell_type: "md", content: "### Detalle directo" }),
      makeCell({ id: "3", cell_type: "py", content: "x = 1" }),
      makeCell({ id: "4", cell_type: "md", content: "Nota bajo H3" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, indentLevel: i.indentLevel }))).toEqual([
      { label: "Capítulo 1", indentLevel: 0 },
      { label: "Detalle directo", indentLevel: 2 },
      { label: "x = 1", indentLevel: 2 },
      { label: "Nota bajo H3", indentLevel: 2 },
    ]);
  });

  it("skips decorative # ====== banners and extracts def, async def, and class with base", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "p1",
        cell_type: "py",
        content: "# ======\ndef entrenar(x):\n    return x * 2",
      }),
      makeCell({
        id: "p2",
        cell_type: "py",
        content: "async def cargar():\n    return []",
      }),
      makeCell({
        id: "p3",
        cell_type: "py",
        content: "class Predictor(Base):\n    pass",
      }),
      makeCell({
        id: "p4",
        cell_type: "py",
        content: "#\ndef despues_de_comentario_vacio():\n    pass",
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, badge: i.badge }))).toEqual([
      { label: "def entrenar()", badge: "PY" },
      { label: "def cargar()", badge: "PY" },
      { label: "class Predictor", badge: "PY" },
      { label: "def despues_de_comentario_vacio()", badge: "PY" },
    ]);
  });

  it("extracts SQL -- resumen comments when out_var is missing or blank, ignoring empty -- comments", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "s1",
        cell_type: "sql",
        content: "-- resumen\nSELECT count(*) FROM eventos",
      }),
      makeCell({
        id: "s2",
        cell_type: "sql",
        out_var: "   ",
        content: "--\n-- resumen real\nSELECT 1",
      }),
      makeCell({
        id: "s3",
        cell_type: "sql",
        content: "--   \nSELECT 1",
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, badge: i.badge }))).toEqual([
      { label: "resumen", badge: "SQL" },
      { label: "resumen real", badge: "SQL" },
      { label: "--", badge: "SQL" },
    ]);
  });

  it("handles empty and whitespace-only cells across md, sql, and py", () => {
    const cells: CellModel[] = [
      makeCell({ id: "e1", cell_type: "md", content: "" }),
      makeCell({ id: "e2", cell_type: "md", content: "   \t\n\n  " }),
      makeCell({ id: "e3", cell_type: "sql", content: "  \n\t " }),
      makeCell({ id: "e4", cell_type: "py", content: "   \n  " }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => i.label)).toEqual([
      "(Markdown vacío)",
      "(Markdown vacío)",
      "(SQL vacío)",
      "(Python vacío)",
    ]);
  });

  it("strips complex HTML prose and falls back when HTML contains no visible text", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "html1",
        cell_type: "md",
        content: '<table class="x"><tr><td>1</td></tr></table>',
      }),
      makeCell({
        id: "html2",
        cell_type: "md",
        content: '<div class="wrapper"><span></span></div>',
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items[0]).toMatchObject({
      label: "1",
      isHeading: false,
      isProse: true,
    });
    expect(items[1]).toMatchObject({
      label: "(Markdown vacío)",
      isHeading: false,
      isProse: true,
    });
  });
});

describe("edge cases: pypi.ts", () => {
  it("resolves deep submodules like sklearn.linear_model to scikit-learn", () => {
    expect(resolvePypiPackage("sklearn.linear_model")).toBe("scikit-learn");
    expect(resolvePypiPackage("sklearn.linear_model.logistic")).toBe(
      "scikit-learn"
    );
    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg:
            "ModuleNotFoundError: No module named 'sklearn.linear_model'",
        })
      )
    ).toBe("scikit-learn");
  });

  it("extracts package names wrapped in double quotes", () => {
    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: 'No module named "sklearn.linear_model"',
        })
      )
    ).toBe("scikit-learn");

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: 'No module named "cv2.dnn"',
        })
      )
    ).toBe("opencv-python");
  });

  it("returns null for non-module errors and empty strings", () => {
    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "NameError",
          error_msg: "name 'sklearn' is not defined",
        })
      )
    ).toBeNull();

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "SyntaxError",
          error_msg: "invalid syntax",
        })
      )
    ).toBeNull();

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: "",
          traceback: "",
        })
      )
    ).toBeNull();

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "",
          error_msg: "",
        })
      )
    ).toBeNull();

    expect(resolvePypiPackage("")).toBe("");
    expect(resolvePypiPackage("   ")).toBe("");
  });

  it("handles alias case variations and surrounding whitespace", () => {
    expect(resolvePypiPackage("  sklearn  ")).toBe("scikit-learn");
    expect(resolvePypiPackage("  SKLEARN.linear_model  ")).toBe("scikit-learn");
    expect(resolvePypiPackage("pil")).toBe("pillow");
    expect(resolvePypiPackage("  PIL.Image  ")).toBe("pillow");
    expect(resolvePypiPackage("bio.Seq")).toBe("biopython");
    expect(resolvePypiPackage("CV2")).toBe("opencv-python");
    expect(resolvePypiPackage("  YAML  ")).toBe("pyyaml");

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: "No module named '  SKLEARN.linear_model  '",
        })
      )
    ).toBe("scikit-learn");

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: "No module named '   '",
        })
      )
    ).toBeNull();

    expect(
      extractMissingPackage(
        makeExecResult({
          error_type: "ModuleNotFoundError",
          error_msg: "   ",
          traceback: "ModuleNotFoundError: No module named 'pil.Image'",
        })
      )
    ).toBe("pillow");
  });
});

describe("edge cases: files.ts", () => {
  it("sorts naturally with large numeric prefixes (1_a, 2_a, 10_a, 100_a)", () => {
    const files = [
      makeFile("100_a", "document"),
      makeFile("10_a", "document"),
      makeFile("2_a", "document"),
      makeFile("1_a", "document"),
    ];

    const sorted = sortWorkspaceFilesNatural(files);
    expect(sorted.map((f) => f.name)).toEqual([
      "1_a",
      "2_a",
      "10_a",
      "100_a",
    ]);
    expect(compareFileNamesNatural("10_a", "100_a")).toBeLessThan(0);
  });

  it("sorts names with Spanish accents and spaces deterministically", () => {
    const files = [
      makeFile("árbol 10.py", "document"),
      makeFile("árbol 2.py", "document"),
      makeFile("análisis final.py", "document"),
      makeFile("datos básicos.py", "document"),
    ];

    const sorted = sortWorkspaceFilesNatural(files);
    expect(sorted.map((f) => f.name)).toEqual([
      "análisis final.py",
      "árbol 2.py",
      "árbol 10.py",
      "datos básicos.py",
    ]);
  });

  it("handles empty file lists cleanly", () => {
    expect(sortWorkspaceFilesNatural([])).toEqual([]);
    const groups = groupWorkspaceFiles([]);
    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.files)).toEqual([[], [], []]);
  });

  it("groups files when only a single category is present", () => {
    const onlyDatasets = [
      makeFile("100_ventas.csv", "dataset"),
      makeFile("2_ventas.csv", "dataset"),
      makeFile("10_ventas.csv", "dataset"),
    ];

    const groups = groupWorkspaceFiles(onlyDatasets);
    expect(groups[0]).toMatchObject({
      category: "dataset",
      label: "DATASETS",
    });
    expect(groups[0].files.map((f) => f.name)).toEqual([
      "2_ventas.csv",
      "10_ventas.csv",
      "100_ventas.csv",
    ]);
    expect(groups[1]).toMatchObject({
      category: "document",
      label: "DOCUMENTOS",
      files: [],
    });
    expect(groups[2]).toMatchObject({
      category: "export",
      label: "EXPORTADOS",
      files: [],
    });
  });
});

describe("edge cases: cells.ts", () => {
  it("changes computeCellHash when cell_type or out_var changes with identical content", () => {
    const basePy: CellModel = {
      id: "c1",
      cell_type: "py",
      out_var: "res",
      content: "SELECT 1",
      status: "fresh",
    };

    const hashPy = computeCellHash(basePy, true, DEFAULT_SETTINGS);
    const hashSql = computeCellHash(
      { ...basePy, cell_type: "sql" },
      true,
      DEFAULT_SETTINGS
    );
    const hashMd = computeCellHash(
      { ...basePy, cell_type: "md" },
      true,
      DEFAULT_SETTINGS
    );
    const hashDifferentOutVar = computeCellHash(
      { ...basePy, out_var: "res_2" },
      true,
      DEFAULT_SETTINGS
    );
    const hashUndefinedOutVar = computeCellHash(
      { ...basePy, out_var: undefined },
      true,
      DEFAULT_SETTINGS
    );

    expect(hashSql).not.toBe(hashPy);
    expect(hashMd).not.toBe(hashPy);
    expect(hashMd).not.toBe(hashSql);
    expect(hashDifferentOutVar).not.toBe(hashPy);
    expect(hashUndefinedOutVar).not.toBe(hashPy);
  });

  it("formats byte boundaries accurately at 0, 512, 1023, 1024, and 1048576", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1048576)).toBe("1.0 MB");
  });

  it("handles getImages for empty array, legacy field, both present, and undefined", () => {
    const base = makeExecResult({ ok: true, kind: "image" });

    expect(getImages(undefined)).toEqual([]);
    expect(getImages({ ...base, images_png_base64: [] })).toEqual([]);
    expect(
      getImages({ ...base, image_png_base64: "legacy_png" })
    ).toEqual(["legacy_png"]);
    expect(
      getImages({
        ...base,
        images_png_base64: [],
        image_png_base64: "legacy_fallback",
      })
    ).toEqual(["legacy_fallback"]);
    expect(
      getImages({
        ...base,
        images_png_base64: ["multi_1", "multi_2"],
        image_png_base64: "legacy_ignored",
      })
    ).toEqual(["multi_1", "multi_2"]);
  });
});

describe("edge cases: settings.ts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("recovers DEFAULT_SETTINGS on corrupt JSON, null, and empty object", () => {
    const corruptStorage = { getItem: () => "{roto" };
    const nullKeyStorage = { getItem: () => null };
    const jsonNullStorage = { getItem: () => "null" };
    const emptyObjStorage = { getItem: () => "{}" };

    expect(loadSettings(corruptStorage)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(nullKeyStorage)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(jsonNullStorage)).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(emptyObjStorage)).toEqual(DEFAULT_SETTINGS);
  });

  it("recovers DEFAULT_SETTINGS when localStorage.getItem throws in a restricted environment", () => {
    const throwingStorage = {
      getItem: () => {
        throw new DOMException("Storage access denied", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("Storage access denied", "SecurityError");
      },
    };

    expect(loadSettings(throwingStorage)).toEqual(DEFAULT_SETTINGS);

    // Also test the default globalThis.localStorage path
    vi.stubGlobal("localStorage", throwingStorage);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
  });

  it("reads from globalThis.localStorage when no storage argument is passed", () => {
    const store = new Map<string, string>([
      [SETTINGS_KEY, JSON.stringify({ theme: "monokai", sampleLimit: 2500 })],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });

    expect(loadSettings()).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "monokai",
      sampleLimit: 2500,
    });
  });
});
