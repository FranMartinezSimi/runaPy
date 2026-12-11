import { describe, expect, it } from "vitest";
import {
  collectPriorNotebookSymbols,
  extractSymbolsFromPython,
} from "../pythonSymbols";

describe("extractSymbolsFromPython", () => {
  it("extracts standard imports, aliases, and from-imports", () => {
    const code = `
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import os.path
from sklearn.model_selection import train_test_split
from config import RANDOM_STATE, get_data_from_dataset, setup_environment
from utils import (
    helper_a,
    helper_b as hb, # comment
)
`;
    const syms = new Set(extractSymbolsFromPython(code));
    expect(syms.has("plt")).toBe(true);
    expect(syms.has("np")).toBe(true);
    expect(syms.has("pd")).toBe(true);
    expect(syms.has("os")).toBe(true);
    expect(syms.has("train_test_split")).toBe(true);
    expect(syms.has("RANDOM_STATE")).toBe(true);
    expect(syms.has("get_data_from_dataset")).toBe(true);
    expect(syms.has("setup_environment")).toBe(true);
    expect(syms.has("helper_a")).toBe(true);
    expect(syms.has("hb")).toBe(true);
    expect(syms.has("helper_b")).toBe(false);
  });

  it("extracts annotated assignments, tuple unpacking, defs and classes", () => {
    const code = `
PATH: str = "./datasets/telco.csv"
df: DataFrame = get_data_from_dataset(PATH)
X_train, X_test, y_train, y_test = train_test_split(X, y)
def train_model(x):
    local_only = 1
    return x
class CustomScaler:
    pass
`;
    const syms = new Set(extractSymbolsFromPython(code));
    expect(syms.has("PATH")).toBe(true);
    expect(syms.has("df")).toBe(true);
    expect(syms.has("X_train")).toBe(true);
    expect(syms.has("y_test")).toBe(true);
    expect(syms.has("train_model")).toBe(true);
    expect(syms.has("CustomScaler")).toBe(true);
    expect(syms.has("local_only")).toBe(false);
  });

  it("ignores comparisons and indented lines", () => {
    const code = `
if x == 1:
    inside = 2
`;
    expect(extractSymbolsFromPython(code)).toEqual([]);
  });
});

describe("collectPriorNotebookSymbols", () => {
  it("collects symbols only from cells before the given index, including SQL out_var", () => {
    const cells = [
      { cell_type: "md" as const, content: "# Intro" },
      { cell_type: "py" as const, content: "import pandas as pd\nfrom config import RANDOM_STATE" },
      { cell_type: "sql" as const, content: "SELECT 1", out_var: "res_sql" },
      { cell_type: "py" as const, content: "df = pd.DataFrame()" },
    ];

    expect(collectPriorNotebookSymbols(cells, 1)).toEqual([]);
    expect(collectPriorNotebookSymbols(cells, 3)).toEqual([
      "RANDOM_STATE",
      "pd",
      "res_sql",
    ]);
  });
});
