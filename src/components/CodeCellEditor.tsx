import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  hoverTooltip,
  keymap,
  lineNumbers,
  type Tooltip,
} from "@codemirror/view";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import {
  copyLineDown,
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  toggleComment,
} from "@codemirror/commands";
import {
  highlightSelectionMatches,
  searchKeymap,
  selectNextOccurrence,
} from "@codemirror/search";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { markdown } from "@codemirror/lang-markdown";
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { CellType } from "../types";

const workbenchHighlight = HighlightStyle.define([
  { tag: t.keyword, color: "#38BDF8", fontWeight: "600" },
  { tag: [t.string, t.special(t.string)], color: "#34D399" },
  { tag: [t.number, t.bool], color: "#F59E0B" },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName)],
    color: "#93C5FD",
  },
  { tag: t.comment, color: "#5C677D", fontStyle: "italic" },
  { tag: [t.operator, t.punctuation], color: "#94A0B8" },
  { tag: t.heading1, color: "#60A5FA", fontWeight: "700", fontSize: "15px" },
  { tag: t.heading2, color: "#93C5FD", fontWeight: "700", fontSize: "14px" },
  { tag: [t.heading3, t.heading], color: "#CBD5E1", fontWeight: "700" },
  { tag: t.strong, color: "#F8FAFC", fontWeight: "700" },
  { tag: t.emphasis, color: "#E2E8F0", fontStyle: "italic" },
  { tag: [t.link, t.url], color: "#38BDF8", textDecoration: "underline" },
  { tag: t.monospace, color: "#34D399" },
  { tag: [t.tagName, t.angleBracket], color: "#F472B6" },
  { tag: t.attributeName, color: "#FBBF24" },
  { tag: t.quote, color: "#94A0B8", fontStyle: "italic" },
]);

const baseTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--text-primary)",
    fontSize: "var(--editor-font-size, 12.5px)",
    fontFamily:
      "var(--editor-font-family, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace)",
  },
  ".cm-content": {
    padding: "2px 0",
    caretColor: "var(--border-active)",
    lineHeight: "1.55",
  },
  ".cm-line": {
    padding: "0 0 0 6px",
  },
  ".cm-activeLine": {
    backgroundColor: "rgba(148, 163, 184, 0.06)",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--text-muted)",
    borderRight: "1px solid var(--border-subtle)",
    minWidth: "28px",
    fontSize: "11px",
    userSelect: "none",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 8px 0 2px",
    minWidth: "24px",
    textAlign: "right",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--border-active)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-selectionBackground, ::selection": {
    backgroundColor: "rgba(59, 130, 246, 0.28) !important",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--border-active)",
  },
  ".cm-selectionMatch": {
    backgroundColor: "rgba(56, 189, 248, 0.18)",
    borderRadius: "2px",
  },
});

// Universal pair auto-closing for (), [], {}, '', "", ``
const universalCloseBrackets = Prec.high(
  EditorState.languageData.of(() => [
    {
      closeBrackets: {
        brackets: ["(", "[", "{", "'", '"', "`"],
        before: ")]}:;>, \n\t",
      },
    },
  ])
);

const PYTHON_KEYWORDS: Completion[] = [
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

const DUCKDB_COMPLETIONS: Completion[] = [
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

const DATA_FILE_EXT_RE = /\.(csv|parquet|xlsx|xls|json|tsv|duckdb|db|sqlite)$/i;

async function pythonCompletionSource(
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

function makeDuckDbCompletionSource(
  filesRef: React.MutableRefObject<string[]>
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

function makePythonLinter(strictRef: React.MutableRefObject<boolean>) {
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
        }>("lint_python", { code, strict: strictRef.current });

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

const pythonHoverTooltip = hoverTooltip(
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

interface Props {
  value: string;
  cellType: CellType;
  sqlSchema?: Record<string, string[]>;
  workspaceFiles?: string[];
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  lintStrict?: boolean;
  onChange: (next: string) => void;
  onRun: () => void;
  onRunAndAdvance?: () => void;
  onFocus: () => void;
}

export function CodeCellEditor({
  value,
  cellType,
  sqlSchema,
  workspaceFiles = [],
  showLineNumbers = true,
  wordWrap = true,
  lintStrict = false,
  onChange,
  onRun,
  onRunAndAdvance,
  onFocus,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef<Compartment>(new Compartment());
  const uiCompartmentRef = useRef<Compartment>(new Compartment());
  const lintCompartmentRef = useRef<Compartment>(new Compartment());
  const filesRef = useRef<string[]>(workspaceFiles);
  const lintStrictRef = useRef<boolean>(lintStrict);
  const onRunRef = useRef(onRun);
  const onRunAdvanceRef = useRef(onRunAndAdvance);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);

  filesRef.current = workspaceFiles;
  lintStrictRef.current = lintStrict;
  onRunRef.current = onRun;
  onRunAdvanceRef.current = onRunAndAdvance;
  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;

  useEffect(() => {
    if (!hostRef.current) return;
    const langComp = langCompartmentRef.current;
    const uiComp = uiCompartmentRef.current;
    const lintComp = lintCompartmentRef.current;
    const langExt =
      cellType === "sql"
        ? sql({ schema: sqlSchema ?? {} })
        : cellType === "md"
          ? markdown()
          : python();

    const duckDbSource = makeDuckDbCompletionSource(filesRef);

    const completionExt =
      cellType === "py"
        ? autocompletion({
            override: [pythonCompletionSource],
            activateOnTyping: true,
            icons: true,
            maxRenderedOptions: 30,
          })
        : cellType === "sql"
          ? [
              autocompletion({
                activateOnTyping: true,
                icons: true,
                maxRenderedOptions: 30,
              }),
              EditorState.languageData.of(() => [{ autocomplete: duckDbSource }]),
            ]
          : [];

    const lintExts =
      cellType === "py"
        ? [makePythonLinter(lintStrictRef), lintGutter(), pythonHoverTooltip]
        : [];

    const uiExts = [
      cellType !== "md" && showLineNumbers
        ? [lineNumbers(), highlightActiveLineGutter()]
        : [],
      wordWrap ? EditorView.lineWrapping : [],
    ];

    const state = EditorState.create({
      doc: value,
      extensions: [
        langComp.of(langExt),
        uiComp.of(uiExts),
        lintComp.of(lintExts),
        EditorState.allowMultipleSelections.of(true),
        drawSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        indentUnit.of(cellType === "py" ? "    " : "  "),
        indentOnInput(),
        bracketMatching(),
        universalCloseBrackets,
        closeBrackets(),
        history(),
        completionExt,
        syntaxHighlighting(workbenchHighlight),
        baseTheme,
        keymap.of([
          {
            key: "Mod-Enter",
            run: () => {
              onRunRef.current();
              return true;
            },
          },
          {
            key: "Shift-Enter",
            run: () => {
              if (onRunAdvanceRef.current) {
                onRunAdvanceRef.current();
              } else {
                onRunRef.current();
              }
              return true;
            },
          },
          {
            key: "Shift-Alt-f",
            run: (view) => {
              if (cellType !== "py") return false;
              const src = view.state.doc.toString();
              invoke<{ ok?: boolean; code?: string }>("format_python", { code: src })
                .then((res) => {
                  if (res?.ok && typeof res.code === "string" && res.code !== src) {
                    view.dispatch({
                      changes: { from: 0, to: view.state.doc.length, insert: res.code },
                    });
                  }
                })
                .catch(() => {});
              return true;
            },
          },
          { key: "Tab", run: acceptCompletion },
          { key: "Ctrl-Space", run: startCompletion },
          { key: "Mod-/", run: toggleComment },
          { key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
          { key: "Alt-ArrowUp", run: moveLineUp },
          { key: "Alt-ArrowDown", run: moveLineDown },
          { key: "Shift-Alt-ArrowDown", run: copyLineDown },
          ...completionKeymap,
          ...closeBracketsKeymap,
          ...searchKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.focusChanged && update.view.hasFocus) {
            onFocusRef.current();
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [cellType]);

  // Dynamically update line numbers & word wrap without recreating the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: uiCompartmentRef.current.reconfigure([
        cellType !== "md" && showLineNumbers
          ? [lineNumbers(), highlightActiveLineGutter()]
          : [],
        wordWrap ? EditorView.lineWrapping : [],
      ]),
    });
  }, [cellType, showLineNumbers, wordWrap]);

  // Re-run linter immediately when strict mode toggles in Settings
  useEffect(() => {
    const view = viewRef.current;
    if (!view || cellType !== "py") return;
    view.dispatch({
      effects: lintCompartmentRef.current.reconfigure([
        makePythonLinter(lintStrictRef),
        lintGutter(),
        pythonHoverTooltip,
      ]),
    });
  }, [cellType, lintStrict]);

  // Dynamically update live SQL schema without recreating the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view || cellType !== "sql") return;
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(
        sql({ schema: sqlSchema ?? {} })
      ),
    });
  }, [cellType, sqlSchema]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return <div ref={hostRef} className="cm-host" />;
}
