import type { CellModel } from "../types";

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const PY_RESERVED = new Set([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
]);

function addIdent(out: Set<string>, raw: string) {
  const name = raw.trim();
  if (name && IDENT_RE.test(name) && !PY_RESERVED.has(name)) {
    out.add(name);
  }
}

/**
 * Extract top-level symbols defined or imported in a single Python cell.
 * Handles:
 *  - `import a, b.c as d`
 *  - `from mod import x, y as z` (including multi-line parenthesized imports)
 *  - `def foo(...)` / `async def foo(...)` / `class Bar...`
 *  - Top-level assignments: `x = 1`, `df: DataFrame = ...`, `X_train, X_test = ...`
 *  - `for x in ...` / `with ... as f:` at top level
 */
export function extractSymbolsFromPython(code: string): string[] {
  const out = new Set<string>();
  if (!code) return [];

  // Normalize parenthesized multi-line `from ... import (\n ...\n)` into single lines
  const normalized = code.replace(
    /from\s+[A-Za-z0-9_.]+\s+import\s*\(([\s\S]*?)\)/g,
    (_m, inner: string) => {
      const cleaned = inner
        .replace(/#[^\n]*/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return `from _ import ${cleaned}`;
    }
  );

  for (const rawLine of normalized.split("\n")) {
    // Only inspect top-level statements (column 0)
    if (!rawLine || rawLine[0] === " " || rawLine[0] === "\t") continue;
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line || line.startsWith("!") || line.startsWith("%")) continue;

    // 1. `from X import a, b as c`
    const fromMatch = line.match(/^from\s+[A-Za-z0-9_.]+\s+import\s+(.+)$/);
    if (fromMatch) {
      for (const part of fromMatch[1].split(",")) {
        const cleaned = part.replace(/[()]/g, "").trim();
        if (!cleaned || cleaned === "*") continue;
        const asMatch = cleaned.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)$/);
        if (asMatch) {
          addIdent(out, asMatch[2]);
        } else {
          addIdent(out, cleaned);
        }
      }
      continue;
    }

    // 2. `import a, b.c as d`
    const importMatch = line.match(/^import\s+(.+)$/);
    if (importMatch) {
      for (const part of importMatch[1].split(",")) {
        const cleaned = part.trim();
        if (!cleaned) continue;
        const asMatch = cleaned.match(/^([A-Za-z0-9_.]+)\s+as\s+([A-Za-z_][A-Za-z0-9_]*)$/);
        if (asMatch) {
          addIdent(out, asMatch[2]);
        } else {
          addIdent(out, cleaned.split(".")[0]);
        }
      }
      continue;
    }

    // 3. `def foo(` / `async def foo(` / `class Bar`
    const defMatch = line.match(/^(?:async\s+)?(?:def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (defMatch) {
      addIdent(out, defMatch[1]);
      continue;
    }

    // 4. Top-level `for x, y in ...:`
    const forMatch = line.match(/^(?:async\s+)?for\s+(.+?)\s+in\s+/);
    if (forMatch) {
      for (const part of forMatch[1].replace(/[()[\]]/g, "").split(",")) {
        addIdent(out, part);
      }
      continue;
    }

    // 5. Top-level `with ... as f:`
    const withAsMatch = line.match(/^with\s+.+\s+as\s+([A-Za-z_][A-Za-z0-9_]*)\s*:/);
    if (withAsMatch) {
      addIdent(out, withAsMatch[1]);
      continue;
    }

    // 6. Top-level assignment: `x = ...`, `df: DataFrame = ...`, `a, b = ...`
    // Ignore comparisons `==`, `!=`, `<=`, `>=`
    const assignMatch = line.match(/^([A-Za-z_][A-Za-z0-9_,\s()]*?)(?::[^=]+)?=(?!=)/);
    if (assignMatch) {
      const lhs = assignMatch[1].replace(/[()]/g, "");
      for (const part of lhs.split(",")) {
        addIdent(out, part);
      }
    }
  }

  return Array.from(out);
}

/**
 * Collect all Python symbols defined in cells preceding `cellIndex` (0-based),
 * including SQL cell `out_var` bindings.
 */
export function collectPriorNotebookSymbols(
  cells: Pick<CellModel, "cell_type" | "content" | "out_var">[],
  cellIndex: number
): string[] {
  const out = new Set<string>();
  const limit = Math.min(cellIndex, cells.length);
  for (let i = 0; i < limit; i++) {
    const c = cells[i];
    if (c.cell_type === "py") {
      for (const sym of extractSymbolsFromPython(c.content)) {
        out.add(sym);
      }
    } else if (c.cell_type === "sql" && c.out_var) {
      addIdent(out, c.out_var);
    }
  }
  return Array.from(out).sort();
}
