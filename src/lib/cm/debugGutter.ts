import { RangeSet, RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, EditorView, GutterMarker, gutter } from "@codemirror/view";

class BreakpointMarker extends GutterMarker {
  toDOM() {
    const dot = document.createElement("span");
    dot.className = "cm-bp-dot";
    dot.textContent = "●";
    return dot;
  }
}

const bpMarker = new BreakpointMarker();

/**
 * Creates a clickable breakpoint gutter and paused-line highlight extension
 * for Python cells in CodeMirror 6.
 */
export function createDebugGutterExtension(
  breakpoints: number[],
  pausedLine: number | null,
  onToggleBreakpoint: (lineNumber: number) => void
): Extension {
  const bpSet = new Set(breakpoints);

  const bpGutter = gutter({
    class: "cm-bp-gutter",
    markers: (view) => {
      const builder = new RangeSetBuilder<GutterMarker>();
      const doc = view.state.doc;
      for (const ln of breakpoints) {
        if (ln >= 1 && ln <= doc.lines) {
          const line = doc.line(ln);
          builder.add(line.from, line.from, bpMarker);
        }
      }
      return builder.finish();
    },
    initialSpacer: () => bpMarker,
    domEventHandlers: {
      mousedown(view, lineBlock) {
        const lineNum = view.state.doc.lineAt(lineBlock.from).number;
        onToggleBreakpoint(lineNum);
        return true;
      },
    },
  });

  const activeLineDeco = EditorView.decorations.compute(["doc"], (state) => {
    if (pausedLine === null || pausedLine < 1 || pausedLine > state.doc.lines) {
      return RangeSet.empty;
    }
    const line = state.doc.line(pausedLine);
    return Decoration.set([
      Decoration.line({ class: "cm-debug-active-line" }).range(line.from),
    ]);
  });

  // Expose bpSet size via no-op facet so Compartment.reconfigure always updates cleanly
  void bpSet;
  return [bpGutter, activeLineDeco];
}
