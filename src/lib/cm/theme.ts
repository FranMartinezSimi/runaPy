import { EditorState, Prec } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { SyntaxThemeId, ThemeId } from "../../types";

interface SyntaxPalette {
  kw: string;
  str: string;
  num: string;
  fn: string;
  type: string;
  cmt: string;
  op: string;
  h1: string;
  h2: string;
  h3: string;
  strong: string;
  em: string;
  tag: string;
  attr: string;
}

const PALETTES: Record<Exclude<SyntaxThemeId, "auto">, SyntaxPalette> = {
  "one-dark": {
    kw: "#c678dd",
    str: "#98c379",
    num: "#d19a66",
    fn: "#61afef",
    type: "#e5c07b",
    cmt: "#6b7280",
    op: "#a1a1aa",
    h1: "#d99b43",
    h2: "#61afef",
    h3: "#e4e4e7",
    strong: "#fafafa",
    em: "#e4e4e7",
    tag: "#e06c75",
    attr: "#d19a66",
  },
  "tokyo-night": {
    kw: "#bb9af7",
    str: "#9ece6a",
    num: "#ff9e64",
    fn: "#7aa2f7",
    type: "#2ac3de",
    cmt: "#565f89",
    op: "#89ddff",
    h1: "#7aa2f7",
    h2: "#bb9af7",
    h3: "#c0caf5",
    strong: "#f8fafc",
    em: "#c0caf5",
    tag: "#f7768e",
    attr: "#e0af68",
  },
  catppuccin: {
    kw: "#cba6f7",
    str: "#a6e3a1",
    num: "#fab387",
    fn: "#89b4fa",
    type: "#f9e2af",
    cmt: "#6c7086",
    op: "#94e2d5",
    h1: "#f9e2af",
    h2: "#89b4fa",
    h3: "#cdd6f4",
    strong: "#ffffff",
    em: "#cdd6f4",
    tag: "#f38ba8",
    attr: "#fab387",
  },
  gruvbox: {
    kw: "#fb4934",
    str: "#b8bb26",
    num: "#d3869b",
    fn: "#fabd2f",
    type: "#83a598",
    cmt: "#928374",
    op: "#fe8019",
    h1: "#fabd2f",
    h2: "#83a598",
    h3: "#ebdbb2",
    strong: "#fbf1c7",
    em: "#ebdbb2",
    tag: "#fb4934",
    attr: "#fe8019",
  },
  "github-light": {
    kw: "#8250df",
    str: "#116329",
    num: "#953800",
    fn: "#0550ae",
    type: "#9a6700",
    cmt: "#6e7781",
    op: "#57606a",
    h1: "#b87920",
    h2: "#0550ae",
    h3: "#18181b",
    strong: "#09090b",
    em: "#27272a",
    tag: "#cf222e",
    attr: "#953800",
  },
};

function buildHighlight(p: SyntaxPalette): HighlightStyle {
  return HighlightStyle.define([
    { tag: t.keyword, color: p.kw, fontWeight: "600" },
    { tag: [t.string, t.special(t.string)], color: p.str },
    { tag: [t.number, t.bool], color: p.num },
    {
      tag: [t.function(t.variableName), t.function(t.propertyName)],
      color: p.fn,
    },
    { tag: [t.typeName, t.className], color: p.type },
    { tag: t.comment, color: p.cmt, fontStyle: "italic" },
    { tag: [t.operator, t.punctuation], color: p.op },
    { tag: t.heading1, color: p.h1, fontWeight: "700", fontSize: "15px" },
    { tag: t.heading2, color: p.h2, fontWeight: "700", fontSize: "14px" },
    { tag: [t.heading3, t.heading], color: p.h3, fontWeight: "700" },
    { tag: t.strong, color: p.strong, fontWeight: "700" },
    { tag: t.emphasis, color: p.em, fontStyle: "italic" },
    { tag: [t.link, t.url], color: p.fn, textDecoration: "underline" },
    { tag: t.monospace, color: p.str },
    { tag: [t.tagName, t.angleBracket], color: p.tag },
    { tag: t.attributeName, color: p.attr },
    { tag: t.quote, color: p.cmt, fontStyle: "italic" },
  ]);
}

const CACHE: Record<Exclude<SyntaxThemeId, "auto">, HighlightStyle> = {
  "one-dark": buildHighlight(PALETTES["one-dark"]),
  "tokyo-night": buildHighlight(PALETTES["tokyo-night"]),
  catppuccin: buildHighlight(PALETTES.catppuccin),
  gruvbox: buildHighlight(PALETTES.gruvbox),
  "github-light": buildHighlight(PALETTES["github-light"]),
};

export const workbenchHighlight = CACHE["one-dark"];

export function resolveSyntaxThemeId(
  syntaxTheme: SyntaxThemeId = "auto",
  uiTheme: ThemeId = "dark"
): Exclude<SyntaxThemeId, "auto"> {
  if (syntaxTheme !== "auto") return syntaxTheme;
  if (uiTheme === "light") return "github-light";
  if (uiTheme === "tokyo-night") return "tokyo-night";
  if (uiTheme === "catppuccin") return "catppuccin";
  if (uiTheme === "gruvbox") return "gruvbox";
  return "one-dark";
}

export function getSyntaxHighlight(
  syntaxTheme: SyntaxThemeId = "auto",
  uiTheme: ThemeId = "dark"
): HighlightStyle {
  return CACHE[resolveSyntaxThemeId(syntaxTheme, uiTheme)];
}

export const baseTheme = EditorView.theme({
  "&": {
    backgroundColor: "transparent",
    color: "var(--text-primary)",
    fontSize: "var(--editor-font-size, 12.5px)",
    fontFamily:
      "var(--editor-font-family, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace)",
    fontVariantLigatures: "var(--editor-ligatures, normal)",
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
    backgroundColor: "rgba(161, 161, 170, 0.06)",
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
    backgroundColor: "rgba(217, 155, 67, 0.24) !important",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--border-active)",
  },
  ".cm-selectionMatch": {
    backgroundColor: "rgba(217, 155, 67, 0.16)",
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
