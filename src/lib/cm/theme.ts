import { EditorState, Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

export const workbenchHighlight = HighlightStyle.define([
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

export const baseTheme = EditorView.theme({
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
export const universalCloseBrackets = Prec.high(
  EditorState.languageData.of(() => [
    {
      closeBrackets: {
        brackets: ["(", "[", "{", "'", '"', "`"],
        before: ")]}:;>, \n\t",
      },
    },
  ])
);
