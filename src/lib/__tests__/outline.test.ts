import { describe, expect, it } from "vitest";
import { buildOutlineItems } from "../outline";
import type { CellModel } from "../../types";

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

describe("buildOutlineItems", () => {
  it("extracts #, ##, ### markdown headings with proper hierarchy and cleans formatting", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "md", content: "# **Introducción** al [proyecto](https://example.com)" }),
      makeCell({ id: "2", cell_type: "md", content: "## `Exploración` inicial" }),
      makeCell({ id: "3", cell_type: "md", content: "### Modelo *final*" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, indent: i.indentLevel, isHeading: i.isHeading }))).toEqual([
      { label: "Introducción al proyecto", indent: 0, isHeading: true },
      { label: "Exploración inicial", indent: 1, isHeading: true },
      { label: "Modelo final", indent: 2, isHeading: true },
    ]);
    expect(items.every((i) => i.badge === null && !i.isProse)).toBe(true);
  });

  it("handles loose markdown prose and strips HTML/markdown markers", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "md", content: "Nota inicial sin título" }),
      makeCell({ id: "2", cell_type: "md", content: "## Sección A" }),
      makeCell({ id: "3", cell_type: "md", content: "> **Resumen** con <em>HTML</em> inline" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items[0]).toMatchObject({
      label: "Nota inicial sin título",
      isHeading: false,
      isProse: true,
      indentLevel: 0,
      badge: null,
    });
    expect(items[2]).toMatchObject({
      label: "Resumen con HTML inline",
      isHeading: false,
      isProse: true,
      indentLevel: 2,
      badge: null,
    });
  });

  it("prioritizes SQL out_var over -- comments and raw SQL", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "1",
        cell_type: "sql",
        out_var: "ventas_mensuales",
        content: "-- Consulta de ventas\nSELECT * FROM ventas",
      }),
      makeCell({
        id: "2",
        cell_type: "sql",
        content: "-- Top 10 clientes\nSELECT * FROM clientes LIMIT 10",
      }),
      makeCell({
        id: "3",
        cell_type: "sql",
        content: "SELECT count(*) FROM pedidos",
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, badge: i.badge }))).toEqual([
      { label: "ventas_mensuales", badge: "SQL" },
      { label: "Top 10 clientes", badge: "SQL" },
      { label: "SELECT count(*) FROM pedidos", badge: "SQL" },
    ]);
  });

  it("extracts Python first-line descriptive comments, def/async def/class, and raw code", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "py", content: "# Cargar dataset de ventas\nimport pandas as pd" }),
      makeCell({ id: "2", cell_type: "py", content: "def calcular_metricas(df):\n    return df.describe()" }),
      makeCell({ id: "3", cell_type: "py", content: "async def fetch_data():\n    return []" }),
      makeCell({ id: "4", cell_type: "py", content: "class PipelineLimpieza:\n    pass" }),
      makeCell({ id: "5", cell_type: "py", content: "df = df.dropna()\ndf.head()" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => ({ label: i.label, badge: i.badge }))).toEqual([
      { label: "Cargar dataset de ventas", badge: "PY" },
      { label: "def calcular_metricas()", badge: "PY" },
      { label: "def fetch_data()", badge: "PY" },
      { label: "class PipelineLimpieza", badge: "PY" },
      { label: "df = df.dropna()", badge: "PY" },
    ]);
  });

  it("ignores decorative Python comment banners like # ==== and falls back to def/class or first line", () => {
    const cells: CellModel[] = [
      makeCell({
        id: "1",
        cell_type: "py",
        content: "# ====================\ndef entrenar_modelo():\n    pass",
      }),
      makeCell({
        id: "2",
        cell_type: "py",
        content: "# ------\nx = 42",
      }),
    ];

    const items = buildOutlineItems(cells);
    expect(items[0].label).toBe("def entrenar_modelo()");
    expect(items[1].label).toBe("# ------");
  });

  it("handles empty cells across md, sql, and py", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "md", content: "   \n  " }),
      makeCell({ id: "2", cell_type: "md", content: "# ***" }),
      makeCell({ id: "3", cell_type: "sql", content: "" }),
      makeCell({ id: "4", cell_type: "py", content: "\n\n" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items.map((i) => i.label)).toEqual([
      "(Markdown vacío)",
      "(Título vacío)",
      "(SQL vacío)",
      "(Python vacío)",
    ]);
  });

  it("clamps child cell indentLevel to 2 even under ### headings", () => {
    const cells: CellModel[] = [
      makeCell({ id: "1", cell_type: "md", content: "### Detalle profundo" }),
      makeCell({ id: "2", cell_type: "py", content: "x = 1" }),
      makeCell({ id: "3", cell_type: "sql", out_var: "res", content: "SELECT 1" }),
    ];

    const items = buildOutlineItems(cells);
    expect(items[0].indentLevel).toBe(2);
    expect(items[1].indentLevel).toBe(2);
    expect(items[2].indentLevel).toBe(2);
  });
});
