import type { MutableRefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import { hoverTooltip, type Tooltip } from "@codemirror/view";
import { linter, type Diagnostic } from "@codemirror/lint";
import type {
  Completion,
  CompletionContext,
  CompletionResult,
} from "@codemirror/autocomplete";

export const PYTHON_KEYWORDS: Completion[] = [
  "import",
  "from",
  "as",
  "def",
  "class",
  "return",
  "if",
  "elif",
  "else",
  "for",
  "while",
  "in",
  "not",
  "and",
  "or",
  "is",
  "None",
  "True",
  "False",
  "with",
  "try",
  "except",
  "finally",
  "raise",
  "lambda",
  "yield",
  "break",
  "continue",
  "pass",
  "assert",
  "async",
  "await",
].map((kw) => ({ label: kw, type: "keyword", boost: -1 }));

export const DUCKDB_COMPLETIONS: Completion[] = [
  { label: "SUMMARIZE", type: "keyword", detail: "DuckDB profile" },
  { label: "DESCRIBE", type: "keyword", detail: "DuckDB schema" },
  { label: "SHOW TABLES", type: "keyword", detail: "DuckDB" },
  { label: "QUALIFY", type: "keyword", detail: "DuckDB window filter" },
  { label: "EXCLUDE", type: "keyword", detail: "SELECT * EXCLUDE (...)" },
  { label: "REPLACE", type: "keyword", detail: "SELECT * REPLACE (...)" },
  { label: "PIVOT", type: "keyword", detail: "DuckDB" },
  { label: "UNPIVOT", type: "keyword", detail: "DuckDB" },
  { label: "COPY", type: "keyword", detail: "Exportar Parquet/CSV" },
  { label: "INSTALL", type: "keyword", detail: "Extensión DuckDB" },
  { label: "LOAD", type: "keyword", detail: "Cargar extensión" },
  { label: "read_csv", type: "function", detail: "read_csv('file.csv')" },
  { label: "read_parquet", type: "function", detail: "read_parquet('file.parquet')" },
  { label: "read_xlsx", type: "function", detail: "read_xlsx('file.xlsx')" },
  { label: "read_json", type: "function", detail: "read_json('file.json')" },
  { label: "date_trunc", type: "function", detail: "date_trunc('month', col)" },
  { label: "strftime", type: "function", detail: "strftime(col, '%Y-%m')" },
  { label: "coalesce", type: "function", detail: "coalesce(a, b)" },
  { label: "nullif", type: "function", detail: "nullif(a, 0)" },
  { label: "string_agg", type: "function", detail: "string_agg(col, ', ')" },
  { label: "regexp_matches", type: "function", detail: "regexp_matches(s, pat)" },
  { label: "quantile_cont", type: "function", detail: "Mediana / percentiles" },
];

export const DATA_FILE_EXT_RE = /\.(csv|parquet|xlsx|xls|json|tsv|duckdb|db|sqlite)$/i;

export async function pythonCompletionSource(
  context: CompletionContext
): Promise<CompletionResult | null> {
  const strMatch = context.matchBefore(/['"][^'"\n]*$/);
  const wordMatch = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*$/);
  const dotTrigger =
    context.pos > 0 &&
    context.state.doc.sliceString(context.pos - 1, context.pos) === ".";

  if (!context.explicit && !strMatch && !wordMatch && !dotTrigger) {
    return null;
  }

  const lineObj = context.state.doc.lineAt(context.pos);
  const line = lineObj.number;
  const col = context.pos - lineObj.from;
  const code = context.state.doc.toString();

  let workerOptions: Completion[] = [];
  try {
    const resp = await invoke<{
      items?: { label: string; type: string; detail?: string; boost?: number }[];
    }>("complete_python", { code, line, col });
    workerOptions = (resp?.items ?? []).map((it) => ({
      label: it.label,
      type: it.type,
      detail: it.detail,
      boost: it.boost,
    }));
  } catch {
    workerOptions = [];
  }

  // Merge Python keywords when typing a bare identifier (not after a dot or inside a string)
  let options = workerOptions;
  if (!dotTrigger && !strMatch && wordMatch) {
    const seen = new Set(workerOptions.map((o) => o.label));
    const typed = wordMatch.text.toLowerCase();
    const extraKw = PYTHON_KEYWORDS.filter(
      (kw) => !seen.has(kw.label) && kw.label.toLowerCase().startsWith(typed)
    );
    options = [...workerOptions, ...extraKw];
  }

  if (options.length === 0) return null;

  let from = context.pos;
  if (strMatch) {
    const lastSlash = strMatch.text.lastIndexOf("/");
    from = lastSlash >= 1 ? strMatch.from + lastSlash + 1 : strMatch.from + 1;
  } else if (wordMatch) {
    from = wordMatch.from;
  }

  return {
    from,
    options,
    validFor: strMatch ? /^[^'"/\n]*$/ : /^[A-Za-z0-9_]*$/,
  };
}

export function makeDuckDbCompletionSource(
  filesRef: MutableRefObject<string[]>
) {
  return async (context: CompletionContext): Promise<CompletionResult | null> => {
    // 1. Navigable file & folder completion inside single quotes: FROM '../datasets/archivo.csv'
    const quoteMatch = context.matchBefore(/'[^'\n]*$/);
    if (quoteMatch) {
      const lastSlash = quoteMatch.text.lastIndexOf("/");
      const from =
        lastSlash >= 1 ? quoteMatch.from + lastSlash + 1 : quoteMatch.from + 1;

      try {
        const resp = await invoke<{
          items?: { label: string; type: string; detail?: string; boost?: number }[];
        }>("complete_python", {
          code: quoteMatch.text,
          line: 1,
          col: quoteMatch.text.length,
        });
        const items = resp?.items ?? [];
        if (items.length > 0) {
          return {
            from,
            options: items.map((it) => ({
              label: it.label,
              type: it.type,
              detail: it.detail,
              boost: it.boost,
            })),
            validFor: /^[^'/\n]*$/,
          };
        }
      } catch {
        // Fallback to local flat workspace file list
      }

      const typed = quoteMatch.text.slice(1).toLowerCase();
      const candidates = filesRef.current
        .filter((f) => DATA_FILE_EXT_RE.test(f) && f.toLowerCase().includes(typed))
        .map<Completion>((f) => ({
          label: f,
          type: "text",
          detail: f.split(".").pop()?.toLowerCase() ?? "archivo",
          boost: 3,
        }));
      if (candidates.length === 0) return null;
      return {
        from: quoteMatch.from + 1,
        options: candidates,
        validFor: /^[^'/\n]*$/,
      };
    }

    // 2. DuckDB keywords & functions
    const wordMatch = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*$/);
    if (!wordMatch && !context.explicit) return null;
    const from = wordMatch ? wordMatch.from : context.pos;
    return {
      from,
      options: DUCKDB_COMPLETIONS,
      validFor: /^[A-Za-z0-9_]*$/,
    };
  };
}

export function makePythonLinter(
  strictRef: MutableRefObject<boolean>,
  knownSymbolsRef: MutableRefObject<string[]>
) {
  return linter(
    async (view): Promise<Diagnostic[]> => {
      const code = view.state.doc.toString();
      if (!code.trim()) return [];
      try {
        const resp = await invoke<{
          diagnostics?: {
            line: number;
            col: number;
            end_line: number;
            end_col: number;
            severity: "error" | "warning";
            code: string;
            message: string;
          }[];
        }>("lint_python", {
          code,
          strict: strictRef.current,
          knownSymbols: knownSymbolsRef.current,
        });

        const doc = view.state.doc;
        const out: Diagnostic[] = [];
        for (const d of resp?.diagnostics ?? []) {
          const startLineNum = Math.max(1, Math.min(doc.lines, d.line || 1));
          const endLineNum = Math.max(
            startLineNum,
            Math.min(doc.lines, d.end_line || startLineNum)
          );
          const sLine = doc.line(startLineNum);
          const eLine = doc.line(endLineNum);

          const from = Math.min(
            sLine.to,
            sLine.from + Math.max(0, (d.col || 1) - 1)
          );
          let to = Math.min(
            eLine.to,
            eLine.from + Math.max(0, (d.end_col || 1) - 1)
          );
          if (to <= from) {
            to = Math.min(doc.length, from + 1);
          }

          out.push({
            from,
            to,
            severity: d.severity === "warning" ? "warning" : "error",
            source: d.code || "ruff",
            message: d.code ? `[${d.code}] ${d.message}` : d.message,
          });
        }
        return out;
      } catch {
        return [];
      }
    },
    { delay: 350 }
  );
}

export const pythonHoverTooltip = hoverTooltip(
  async (view, pos): Promise<Tooltip | null> => {
    const lineObj = view.state.doc.lineAt(pos);
    const col = pos - lineObj.from;
    const text = lineObj.text;

    // Only trigger when hovering over an identifier character
    if (col >= text.length || !/[A-Za-z0-9_]/.test(text[col])) {
      return null;
    }

    let start = col;
    while (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) start--;
    let end = col;
    while (end < text.length && /[A-Za-z0-9_]/.test(text[end])) end++;

    const code = view.state.doc.toString();
    try {
      const resp = await invoke<{
        found?: boolean;
        title?: string;
        kind?: string;
        signature?: string;
        doc?: string;
      }>("hover_python", { code, line: lineObj.number, col });

      if (!resp?.found) return null;

      return {
        pos: lineObj.from + start,
        end: lineObj.from + end,
        above: true,
        create() {
          const dom = document.createElement("div");
          dom.className = "cm-runa-hover";

          const head = document.createElement("div");
          head.className = "cm-runa-hover-head";

          const badge = document.createElement("span");
          badge.className = "cm-runa-hover-kind";
          badge.textContent = resp.kind || "symbol";
          head.appendChild(badge);

          const sig = document.createElement("pre");
          sig.className = "cm-runa-hover-sig";
          sig.textContent = resp.signature || resp.title || "";
          head.appendChild(sig);
          dom.appendChild(head);

          if (resp.doc) {
            const docEl = document.createElement("pre");
            docEl.className = "cm-runa-hover-doc";
            docEl.textContent = resp.doc;
            dom.appendChild(docEl);
          }
          return { dom };
        },
      };
    } catch {
      return null;
    }
  },
  { hoverTime: 350 }
);
