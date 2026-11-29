import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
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
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#93C5FD" },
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
    fontFamily: "var(--editor-font-family, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace)",
  },
  ".cm-content": {
    padding: "2px 0",
    caretColor: "var(--border-active)",
    lineHeight: "1.55",
  },
  ".cm-line": {
    padding: "0 0 0 6px",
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
});

async function pythonCompletionSource(
  context: CompletionContext
): Promise<CompletionResult | null> {
  const quoteMatch = context.matchBefore(/\[['"][^'"]*$/);
  const wordMatch = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*$/);
  const dotTrigger = context.pos > 0 && context.state.doc.sliceString(context.pos - 1, context.pos) === ".";

  if (!context.explicit && !quoteMatch && !wordMatch && !dotTrigger) {
    return null;
  }

  const lineObj = context.state.doc.lineAt(context.pos);
  const line = lineObj.number;
  const col = context.pos - lineObj.from;
  const code = context.state.doc.toString();

  try {
    const resp = await invoke<{
      items?: { label: string; type: string; detail?: string }[];
    }>("complete_python", { code, line, col });
    const items = resp?.items ?? [];
    if (items.length === 0) return null;

    let from = context.pos;
    if (quoteMatch) {
      from = quoteMatch.from + 2;
    } else if (wordMatch) {
      from = wordMatch.from;
    }

    return {
      from,
      options: items.map((it) => ({
        label: it.label,
        type: it.type,
        detail: it.detail,
      })),
    };
  } catch {
    return null;
  }
}

interface Props {
  value: string;
  cellType: CellType;
  sqlSchema?: Record<string, string[]>;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  onChange: (next: string) => void;
  onRun: () => void;
  onRunAndAdvance?: () => void;
  onFocus: () => void;
}

export function CodeCellEditor({
  value,
  cellType,
  sqlSchema,
  showLineNumbers = true,
  wordWrap = true,
  onChange,
  onRun,
  onRunAndAdvance,
  onFocus,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef<Compartment>(new Compartment());
  const uiCompartmentRef = useRef<Compartment>(new Compartment());
  const onRunRef = useRef(onRun);
  const onRunAdvanceRef = useRef(onRunAndAdvance);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);

  onRunRef.current = onRun;
  onRunAdvanceRef.current = onRunAndAdvance;
  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;

  useEffect(() => {
    if (!hostRef.current) return;
    const langComp = langCompartmentRef.current;
    const uiComp = uiCompartmentRef.current;
    const langExt =
      cellType === "sql"
        ? sql({ schema: sqlSchema ?? {} })
        : cellType === "md"
          ? markdown()
          : python();

    const completionExt =
      cellType === "py"
        ? autocompletion({ override: [pythonCompletionSource] })
        : cellType === "sql"
          ? autocompletion()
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
        indentUnit.of(cellType === "py" ? "    " : "  "),
        indentOnInput(),
        bracketMatching(),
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
          ...closeBracketsKeymap,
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
