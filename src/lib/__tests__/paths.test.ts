import { describe, expect, it } from "vitest";
import { buildFileInsertContent, toRelativePath } from "../paths";

describe("toRelativePath", () => {
  it("resolves sibling folder paths with ../", () => {
    expect(
      toRelativePath(
        "/Users/fran/proyecto/notebooks",
        "/Users/fran/proyecto/datasets/creditcard.csv"
      )
    ).toBe("../datasets/creditcard.csv");
  });

  it("resolves files in the same folder without ./ prefix", () => {
    expect(
      toRelativePath("/Users/fran/proyecto/", "/Users/fran/proyecto/ventas.csv")
    ).toBe("ventas.csv");
  });

  it("resolves nested subdirectories cleanly", () => {
    expect(
      toRelativePath(
        "/Users/fran/proyecto",
        "/Users/fran/proyecto/data/raw/2026/orders.parquet"
      )
    ).toBe("data/raw/2026/orders.parquet");
  });

  it("handles multiple levels up", () => {
    expect(
      toRelativePath("/a/b/c/d", "/a/data/file.xlsx")
    ).toBe("../../../data/file.xlsx");
  });

  it("falls back gracefully when fromDir is empty", () => {
    expect(toRelativePath("", "/tmp/test.csv")).toBe("/tmp/test.csv");
  });
});

describe("buildFileInsertContent", () => {
  it("generates pd.read_csv snippet for empty python cell", () => {
    expect(buildFileInsertContent("../datasets/creditcard.csv", "py", "")).toBe(
      'df = pd.read_csv("../datasets/creditcard.csv")\ndf'
    );
  });

  it("generates pd.read_parquet and pd.read_excel snippets", () => {
    expect(buildFileInsertContent("data.parquet", "py", "   ")).toBe(
      'df = pd.read_parquet("data.parquet")\ndf'
    );
    expect(buildFileInsertContent("hoja.xlsx", "py", "")).toBe(
      'df = pd.read_excel("hoja.xlsx")\ndf'
    );
  });

  it("generates DuckDB SELECT for empty sql cell", () => {
    expect(buildFileInsertContent("../datasets/creditcard.csv", "sql", "")).toBe(
      "SELECT * FROM '../datasets/creditcard.csv' LIMIT 50"
    );
  });

  it("appends quoted relative path when cell already has code", () => {
    expect(
      buildFileInsertContent("../datasets/creditcard.csv", "py", "df = pd.read_csv(")
    ).toBe('df = pd.read_csv(\n"../datasets/creditcard.csv"');
    expect(
      buildFileInsertContent("../datasets/creditcard.csv", "sql", "SELECT * FROM ")
    ).toBe("SELECT * FROM '../datasets/creditcard.csv'");
  });
});
