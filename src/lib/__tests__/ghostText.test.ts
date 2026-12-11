import { describe, expect, it } from "vitest";
import {
  applyTypeThrough,
  buildPriorCellsContext,
  nextWordSlice,
} from "../ghostText";

describe("nextWordSlice", () => {
  it("accepts one logical word or punctuation token at a time", () => {
    expect(nextWordSlice("read_csv('a.csv')")).toEqual({
      head: "read_csv",
      rest: "('a.csv')",
    });
    expect(nextWordSlice("('a.csv')")).toEqual({
      head: "('",
      rest: "a.csv')",
    });
    expect(nextWordSlice("  tenure")).toEqual({
      head: "  tenure",
      rest: "",
    });
  });

  it("handles leading newlines and indentation cleanly", () => {
    expect(nextWordSlice("\n    return x")).toEqual({
      head: "\n    ",
      rest: "return x",
    });
    expect(nextWordSlice("")).toEqual({ head: "", rest: "" });
  });
});

describe("applyTypeThrough", () => {
  it("advances ghost text when typed text matches prefix", () => {
    expect(applyTypeThrough("groupby('Churn')", "gro")).toBe("upby('Churn')");
    expect(applyTypeThrough("abc", "abc")).toBe("");
  });

  it("returns null when typed text diverges", () => {
    expect(applyTypeThrough("groupby('Churn')", "x")).toBeNull();
    expect(applyTypeThrough("", "a")).toBeNull();
  });
});

describe("buildPriorCellsContext", () => {
  it("collects preceding executable cells and skips markdown", () => {
    const cells = [
      { cell_type: "md" as const, content: "# Heading" },
      { cell_type: "py" as const, content: "import pandas as pd" },
      { cell_type: "sql" as const, content: "SELECT * FROM df", out_var: "q1" },
      { cell_type: "py" as const, content: "df.head()" },
    ];
    const ctx = buildPriorCellsContext(cells, 3);
    expect(ctx).toContain("# [02] PY\nimport pandas as pd");
    expect(ctx).toContain("# [03] SQL -> q1\nSELECT * FROM df");
    expect(ctx).not.toContain("# Heading");
    expect(ctx).not.toContain("df.head()");
  });

  it("truncates to maxChars keeping the most recent cells", () => {
    const cells = [
      { cell_type: "py" as const, content: "a = " + "1".repeat(200) },
      { cell_type: "py" as const, content: "recent_var = 42" },
    ];
    const ctx = buildPriorCellsContext(cells, 2, 80);
    expect(ctx.startsWith("...\n")).toBe(true);
    expect(ctx).toContain("recent_var = 42");
  });
});
