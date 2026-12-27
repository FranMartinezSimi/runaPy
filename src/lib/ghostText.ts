import {
  Prec,
  StateEffect,
  StateField,
  type Extension,
  type Range,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  WidgetType,
  keymap,
  type DecorationSet,
} from "@codemirror/view";
import { completionStatus } from "@codemirror/autocomplete";
import { translate } from "./i18n";
import type { CellModel, Language } from "../types";

export interface GhostState {
  status: "idle" | "loading" | "visible";
  pos: number;
  text: string;
  requestId: string | null;
  error: string | null;
  promptOpen: boolean;
  promptPos: number;
}

const EMPTY_GHOST: GhostState = {
  status: "idle",
  pos: 0,
  text: "",
  requestId: null,
  error: null,
  promptOpen: false,
  promptPos: 0,
};

export const openPromptEffect = StateEffect.define<number>();
export const closePromptEffect = StateEffect.define<void>();
export const startGhostEffect = StateEffect.define<{
  pos: number;
  requestId: string;
}>();
export const updateGhostEffect = StateEffect.define<{
  requestId: string;
  text: string;
  done?: boolean;
}>();
export const errorGhostEffect = StateEffect.define<{
  requestId: string;
  message: string;
}>();
export const setGhostPartialEffect = StateEffect.define<{
  pos: number;
  text: string;
}>();
export const clearGhostEffect = StateEffect.define<void>();

/**
 * Split off the next logical word/token for VS Code-style partial acceptance (Cmd+Right).
 * Keeps leading whitespace with the word, or advances across a newline boundary cleanly.
 */
export function nextWordSlice(text: string): { head: string; rest: string } {
  if (!text) return { head: "", rest: "" };
  if (text.startsWith("\n")) {
    const m = text.match(/^\n[ \t]*/);
    const head = m ? m[0] : "\n";
    return { head, rest: text.slice(head.length) };
  }
  const m = text.match(/^[ \t]*(?:[A-Za-z0-9_]+|[^\sA-Za-z0-9_]+)/);
  if (!m) {
    return { head: text, rest: "" };
  }
  const head = m[0];
  return { head, rest: text.slice(head.length) };
}

/**
 * Type-through matching: if the user types characters matching the prefix of the
 * currently displayed ghost text, advance the ghost text instead of dismissing it.
 */
export function applyTypeThrough(
  ghostText: string,
  inserted: string
): string | null {
  if (!ghostText || !inserted) return null;
  if (ghostText.startsWith(inserted)) {
    return ghostText.slice(inserted.length);
  }
  return null;
}

/**
 * Build compact prior-cell code context for preceding executable cells.
 */
export function buildPriorCellsContext(
  cells: Pick<CellModel, "cell_type" | "content" | "out_var">[],
  upToIndex: number,
  maxChars = 3500
): string {
  const parts: string[] = [];
  const limit = Math.min(upToIndex, cells.length);
  for (let i = 0; i < limit; i++) {
    const c = cells[i];
    if (c.cell_type !== "py" && c.cell_type !== "sql") continue;
    const body = c.content.trim();
    if (!body) continue;
    const num = String(i + 1).padStart(2, "0");
    const hdr =
      c.cell_type === "sql"
        ? `# [${num}] SQL${c.out_var ? ` -> ${c.out_var}` : ""}`
        : `# [${num}] PY`;
    parts.push(`${hdr}\n${body}`);
  }
  const joined = parts.join("\n\n");
  if (joined.length <= maxChars) return joined;
  return "...\n" + joined.slice(joined.length - maxChars);
}

class GhostInlineWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly showHint: boolean
  ) {
    super();
  }
  eq(other: GhostInlineWidget) {
    return this.text === other.text && this.showHint === other.showHint;
  }
  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = "cm-ghost-inline";
    wrap.textContent = this.text;
    if (this.showHint) {
      const hint = document.createElement("span");
      hint.className = "cm-ghost-hint";
      hint.textContent = " Tab";
      wrap.appendChild(hint);
    }
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

class GhostBlockWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly showHint: boolean,
    readonly hintText: string
  ) {
    super();
  }
  eq(other: GhostBlockWidget) {
    return (
      this.text === other.text &&
      this.showHint === other.showHint &&
      this.hintText === other.hintText
    );
  }
  toDOM() {
    const bubble = document.createElement("div");
    bubble.className = "cm-ghost-block cm-ai-bubble";

    const head = document.createElement("div");
    head.className = "cm-ai-bubble-head";
    const title = document.createElement("span");
    title.className = "cm-ai-bubble-title";
    title.textContent = "✦ AI Suggestion";
    const privacy = document.createElement("span");
    privacy.className = "cm-ai-bubble-privacy";
    privacy.textContent = "Schema only · 0 rows";
    head.appendChild(title);
    head.appendChild(privacy);
    bubble.appendChild(head);

    const diff = document.createElement("pre");
    diff.className = "cm-ai-bubble-diff";
    diff.textContent = this.text
      .split("\n")
      .map((line) => `+ ${line}`)
      .join("\n");
    bubble.appendChild(diff);

    if (this.showHint) {
      const bar = document.createElement("div");
      bar.className = "cm-ghost-block-hint";
      bar.textContent = this.hintText;
      bubble.appendChild(bar);
    }
    return bubble;
  }
  ignoreEvent() {
    return true;
  }
}

class GhostStatusWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly isError: boolean,
    readonly cancelTitle: string,
    readonly onDismiss: (view: EditorView) => void
  ) {
    super();
  }
  eq(other: GhostStatusWidget) {
    return (
      this.label === other.label &&
      this.isError === other.isError &&
      this.cancelTitle === other.cancelTitle
    );
  }
  toDOM(view: EditorView) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = this.isError ? "cm-ghost-error" : "cm-ghost-loading";
    btn.textContent = this.label;
    btn.title = this.cancelTitle;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onDismiss(view);
    });
    return btn;
  }
  ignoreEvent() {
    return true;
  }
}

class InlinePromptWidget extends WidgetType {
  constructor(
    readonly anchorPos: number,
    readonly placeholder: string,
    readonly submitTitle: string,
    readonly closeTitle: string,
    readonly onSubmit: (view: EditorView, pos: number, instruction: string) => void,
    readonly onClose: (view: EditorView, pos: number) => void
  ) {
    super();
  }
  eq(other: InlinePromptWidget) {
    return (
      this.anchorPos === other.anchorPos &&
      this.placeholder === other.placeholder
    );
  }
  toDOM(view: EditorView) {
    const box = document.createElement("div");
    box.className = "cm-ai-inline-box";

    const badge = document.createElement("span");
    badge.className = "cm-ai-inline-badge";
    badge.textContent = "✦";
    box.appendChild(badge);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "cm-ai-inline-input";
    input.placeholder = this.placeholder;
    input.autocomplete = "off";
    input.spellcheck = false;
    box.appendChild(input);

    const submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = "cm-ai-inline-btn";
    submitBtn.textContent = "↵";
    submitBtn.title = this.submitTitle;
    box.appendChild(submitBtn);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "cm-ai-inline-btn muted";
    closeBtn.textContent = "✕";
    closeBtn.title = this.closeTitle;
    box.appendChild(closeBtn);

    const doSubmit = () => {
      const text = input.value.trim();
      this.onSubmit(view, this.anchorPos, text);
    };

    const doClose = () => {
      this.onClose(view, this.anchorPos);
    };

    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        doSubmit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        doClose();
      }
    });

    submitBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      doSubmit();
    });

    closeBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      doClose();
    });

    // Prevent CodeMirror from stealing clicks inside the inline input
    box.addEventListener("mousedown", (e) => {
      e.stopPropagation();
    });

    requestAnimationFrame(() => {
      input.focus();
    });

    return box;
  }
  ignoreEvent() {
    return true;
  }
}

export interface GhostTextOptions {
  isEnabled: () => boolean;
  getLanguage: () => Language;
  onTrigger: (view: EditorView, pos: number, instruction?: string) => void;
  onCancel: (requestId: string | null) => void;
}

export const ghostStateField = StateField.define<GhostState>({
  create: () => EMPTY_GHOST,
  update(state, tr) {
    let next = state;

    // 1. Handle document edits (support type-through when ghost is visible)
    if (tr.docChanged) {
      let typeThroughHandled = false;
      if (next.status === "visible" && next.text && !next.promptOpen) {
        let singleInsert: { from: number; to: number; text: string } | null = null;
        let changeCount = 0;
        tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
          changeCount++;
          singleInsert = { from: fromA, to: toA, text: inserted.toString() };
        });
        if (
          changeCount === 1 &&
          singleInsert !== null &&
          (singleInsert as { from: number; to: number; text: string }).from ===
            next.pos &&
          (singleInsert as { from: number; to: number; text: string }).to ===
            next.pos
        ) {
          const ins = (singleInsert as { from: number; to: number; text: string })
            .text;
          const remaining = applyTypeThrough(next.text, ins);
          if (remaining !== null) {
            typeThroughHandled = true;
            next = remaining
              ? { ...next, pos: next.pos + ins.length, text: remaining }
              : EMPTY_GHOST;
          }
        }
      }
      if (!typeThroughHandled) {
        next = EMPTY_GHOST;
      }
    } else if (
      tr.selection &&
      !next.promptOpen &&
      (next.status !== "idle" || next.error !== null)
    ) {
      const head = tr.state.selection.main.head;
      if (head !== next.pos) {
        next = EMPTY_GHOST;
      }
    }

    // 2. Apply explicit ghost effects
    for (const e of tr.effects) {
      if (e.is(openPromptEffect)) {
        next = {
          ...EMPTY_GHOST,
          promptOpen: true,
          promptPos: Math.min(e.value, tr.state.doc.length),
        };
      } else if (e.is(closePromptEffect)) {
        next = { ...next, promptOpen: false };
      } else if (e.is(startGhostEffect)) {
        next = {
          status: "loading",
          pos: Math.min(e.value.pos, tr.state.doc.length),
          text: "",
          requestId: e.value.requestId,
          error: null,
          promptOpen: false,
          promptPos: 0,
        };
      } else if (e.is(updateGhostEffect)) {
        if (next.requestId && next.requestId === e.value.requestId) {
          next = {
            ...next,
            status: e.value.done ? "visible" : "loading",
            text: e.value.text,
            error: null,
          };
        }
      } else if (e.is(errorGhostEffect)) {
        if (next.requestId && next.requestId === e.value.requestId) {
          next = {
            ...next,
            status: "idle",
            text: "",
            requestId: null,
            error: e.value.message,
          };
        }
      } else if (e.is(setGhostPartialEffect)) {
        next = e.value.text
          ? {
              status: "visible",
              pos: Math.min(e.value.pos, tr.state.doc.length),
              text: e.value.text,
              requestId: null,
              error: null,
              promptOpen: false,
              promptPos: 0,
            }
          : EMPTY_GHOST;
      } else if (e.is(clearGhostEffect)) {
        next = EMPTY_GHOST;
      }
    }

    return next;
  },
});

export function createGhostTextExtension(opts: GhostTextOptions): Extension {
  const decorations = EditorView.decorations.compute(
    [ghostStateField],
    (state): DecorationSet => {
      const g = state.field(ghostStateField);
      const items: Range<Decoration>[] = [];
      const lang = opts.getLanguage();

      if (g.promptOpen) {
        const line = state.doc.lineAt(Math.min(g.promptPos, state.doc.length));
        items.push(
          Decoration.widget({
            widget: new InlinePromptWidget(
              g.promptPos,
              translate(lang, "ghost.promptPlaceholder"),
              translate(lang, "ghost.submitTitle"),
              translate(lang, "ghost.closeTitle"),
              (view, pos, instruction) => {
                view.focus();
                opts.onTrigger(view, pos, instruction || undefined);
              },
              (view, pos) => {
                view.dispatch({
                  effects: closePromptEffect.of(),
                  selection: { anchor: Math.min(pos, view.state.doc.length) },
                });
                view.focus();
              }
            ),
            block: true,
            side: -1,
          }).range(line.from)
        );
      }

      const safePos = Math.min(g.pos, state.doc.length);

      const dismissStatus = (view: EditorView) => {
        const cur = view.state.field(ghostStateField);
        if (cur.requestId) {
          opts.onCancel(cur.requestId);
        }
        view.dispatch({ effects: clearGhostEffect.of() });
        view.focus();
      };

      const cancelTitle = translate(lang, "ghost.cancelTitle");

      if (g.error) {
        items.push(
          Decoration.widget({
            widget: new GhostStatusWidget(
              `✦ ${g.error} ×`,
              true,
              cancelTitle,
              dismissStatus
            ),
            side: 1,
          }).range(safePos)
        );
      } else if (g.status === "loading" && !g.text) {
        items.push(
          Decoration.widget({
            widget: new GhostStatusWidget(
              "✦ ··· ×",
              false,
              cancelTitle,
              dismissStatus
            ),
            side: 1,
          }).range(safePos)
        );
      } else if (g.text) {
        const nlIdx = g.text.indexOf("\n");
        const isDone = g.status === "visible";
        if (nlIdx === -1) {
          items.push(
            Decoration.widget({
              widget: new GhostInlineWidget(g.text, isDone),
              side: 1,
            }).range(safePos)
          );
        } else {
          const firstLine = g.text.slice(0, nlIdx);
          const restLines = g.text.slice(nlIdx + 1);
          if (firstLine) {
            items.push(
              Decoration.widget({
                widget: new GhostInlineWidget(firstLine, false),
                side: 1,
              }).range(safePos)
            );
          }
          const lineEnd = state.doc.lineAt(safePos).to;
          items.push(
            Decoration.widget({
              widget: new GhostBlockWidget(
                restLines,
                isDone,
                translate(lang, "ghost.blockHint")
              ),
              block: true,
              side: 1,
            }).range(lineEnd)
          );
        }
      }

      return Decoration.set(items, true);
    }
  );

  const ghostKeymap = Prec.high(
    keymap.of([
      {
        key: "Alt-\\",
        run: (view) => {
          if (!opts.isEnabled()) return false;
          const pos = view.state.selection.main.head;
          opts.onTrigger(view, pos, undefined);
          return true;
        },
      },
      {
        key: "Mod-k",
        run: (view) => {
          if (!opts.isEnabled()) return false;
          const g = view.state.field(ghostStateField);
          if (g.requestId) {
            opts.onCancel(g.requestId);
          }
          const pos = view.state.selection.main.head;
          view.dispatch({ effects: openPromptEffect.of(pos) });
          return true;
        },
      },
      {
        key: "Tab",
        run: (view) => {
          // Zed rule: deterministic autocomplete popup always takes strict priority over ghost text
          if (completionStatus(view.state) === "active") return false;
          const g = view.state.field(ghostStateField);
          if (!g.text) return false;
          if (g.requestId) {
            opts.onCancel(g.requestId);
          }
          const pos = Math.min(g.pos, view.state.doc.length);
          view.dispatch({
            changes: { from: pos, insert: g.text },
            selection: { anchor: pos + g.text.length },
            effects: clearGhostEffect.of(),
          });
          return true;
        },
      },
      {
        key: "Mod-ArrowRight",
        run: (view) => {
          const g = view.state.field(ghostStateField);
          if (!g.text || g.status !== "visible") return false;
          const { head, rest } = nextWordSlice(g.text);
          if (!head) return false;
          const pos = Math.min(g.pos, view.state.doc.length);
          view.dispatch({
            changes: { from: pos, insert: head },
            selection: { anchor: pos + head.length },
            effects: rest
              ? setGhostPartialEffect.of({ pos: pos + head.length, text: rest })
              : clearGhostEffect.of(),
          });
          return true;
        },
      },
      {
        key: "Escape",
        run: (view) => {
          const g = view.state.field(ghostStateField);
          if (g.promptOpen || g.status !== "idle" || g.text || g.error) {
            if (g.requestId) {
              opts.onCancel(g.requestId);
            }
            view.dispatch({ effects: clearGhostEffect.of() });
            return true;
          }
          return false;
        },
      },
    ])
  );

  // Cancel any in-flight CLI request if the user edits or moves cursor away while loading
  const cancelOnClear = EditorView.updateListener.of((update) => {
    if (!update.docChanged && !update.selectionSet) return;
    const prev = update.startState.field(ghostStateField);
    const curr = update.state.field(ghostStateField);
    if (prev.requestId && !curr.requestId) {
      opts.onCancel(prev.requestId);
    }
  });

  return [ghostStateField, decorations, ghostKeymap, cancelOnClear];
}
