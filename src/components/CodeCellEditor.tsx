import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Compartment, EditorState } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { lintGutter } from "@codemirror/lint";
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  startCompletion,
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
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { useI18n } from "../lib/i18nContext";
import type {
  AiCliProvider,
  CellType,
  Language,
  SyntaxThemeId,
  ThemeId,
} from "../types";
import {
  cancelAiSuggestion,
  nextAiRequestId,
  requestAiSuggestion,
} from "../lib/aiEvents";
import {
  clearGhostEffect,
  createGhostTextExtension,
  errorGhostEffect,
  ghostStateField,
  openPromptEffect,
  startGhostEffect,
  updateGhostEffect,
} from "../lib/ghostText";
import {
  baseTheme,
  getSyntaxHighlight,
  universalCloseBrackets,
} from "../lib/cm/theme";
import {
  makeDuckDbCompletionSource,
  makePythonLinter,
  pythonCompletionSource,
  pythonHoverTooltip,
} from "../lib/cm/sources";
import { createDebugGutterExtension } from "../lib/cm/debugGutter";

interface Props {
  value: string;
  cellType: CellType;
  sqlSchema?: Record<string, string[]>;
  workspaceFiles?: string[];
  knownSymbols?: string[];
  priorCellsContext?: string;
  aiEnabled?: boolean;
  aiProvider?: AiCliProvider;
  aiModel?: string;
  aiCustomCommand?: string;
  aiPromptSignal?: number;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
  lintStrict?: boolean;
  syntaxTheme?: SyntaxThemeId;
  uiTheme?: ThemeId;
  breakpoints?: number[];
  pausedLine?: number | null;
  onToggleBreakpoint?: (line: number) => void;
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
  knownSymbols = [],
  priorCellsContext = "",
  aiEnabled = false,
  aiProvider = "off",
  aiModel = "",
  aiCustomCommand = "",
  aiPromptSignal = 0,
  showLineNumbers = true,
  wordWrap = true,
  lintStrict = false,
  syntaxTheme = "auto",
  uiTheme = "dark",
  breakpoints = [],
  pausedLine = null,
  onToggleBreakpoint,
  onChange,
  onRun,
  onRunAndAdvance,
  onFocus,
}: Props) {
  const { lang } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const langRef = useRef<Language>(lang);
  langRef.current = lang;
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef<Compartment>(new Compartment());
  const uiCompartmentRef = useRef<Compartment>(new Compartment());
  const lintCompartmentRef = useRef<Compartment>(new Compartment());
  const syntaxCompartmentRef = useRef<Compartment>(new Compartment());
  const debugCompartmentRef = useRef<Compartment>(new Compartment());
  const onToggleBreakpointRef = useRef(onToggleBreakpoint);
  onToggleBreakpointRef.current = onToggleBreakpoint;
  const breakpointsKey = breakpoints.join(",");
  const filesRef = useRef<string[]>(workspaceFiles);
  const knownSymbolsRef = useRef<string[]>(knownSymbols);
  const priorCellsRef = useRef<string>(priorCellsContext);
  const aiEnabledRef = useRef<boolean>(aiEnabled);
  const aiProviderRef = useRef<AiCliProvider>(aiProvider);
  const aiModelRef = useRef<string>(aiModel);
  const aiCustomCommandRef = useRef<string>(aiCustomCommand);
  const lintStrictRef = useRef<boolean>(lintStrict);
  const onRunRef = useRef(onRun);
  const onRunAdvanceRef = useRef(onRunAndAdvance);
  const onChangeRef = useRef(onChange);
  const onFocusRef = useRef(onFocus);
  const lastPromptSignalRef = useRef<number>(aiPromptSignal);

  filesRef.current = workspaceFiles;
  knownSymbolsRef.current = knownSymbols;
  priorCellsRef.current = priorCellsContext;
  aiEnabledRef.current = aiEnabled;
  aiProviderRef.current = aiProvider;
  aiModelRef.current = aiModel;
  aiCustomCommandRef.current = aiCustomCommand;
  lintStrictRef.current = lintStrict;
  const knownSymbolsKey = knownSymbols.join(",");
  onRunRef.current = onRun;
  onRunAdvanceRef.current = onRunAndAdvance;
  onChangeRef.current = onChange;
  onFocusRef.current = onFocus;

  useEffect(() => {
    if (!hostRef.current) return;
    const langComp = langCompartmentRef.current;
    const uiComp = uiCompartmentRef.current;
    const lintComp = lintCompartmentRef.current;
    const syntaxComp = syntaxCompartmentRef.current;
    const debugComp = debugCompartmentRef.current;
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
        ? [
            makePythonLinter(lintStrictRef, knownSymbolsRef),
            lintGutter(),
            pythonHoverTooltip,
          ]
        : [];

    const uiExts = [
      cellType !== "md" && showLineNumbers
        ? [lineNumbers(), highlightActiveLineGutter()]
        : [],
      wordWrap ? EditorView.lineWrapping : [],
    ];

    const ghostExt =
      cellType === "py" || cellType === "sql"
        ? createGhostTextExtension({
            isEnabled: () =>
              aiEnabledRef.current && aiProviderRef.current !== "off",
            getLanguage: () => langRef.current,
            onCancel: (reqId) => cancelAiSuggestion(reqId),
            onTrigger: (view, pos, instruction) => {
              const prev = view.state.field(ghostStateField);
              if (prev.requestId) {
                cancelAiSuggestion(prev.requestId);
              }
              const requestId = nextAiRequestId();
              const docText = view.state.doc.toString();
              const safePos = Math.min(pos, docText.length);
              const prefix = docText.slice(0, safePos);
              const suffix = docText.slice(safePos);

              view.dispatch({
                effects: startGhostEffect.of({ pos: safePos, requestId }),
              });

              void requestAiSuggestion(
                {
                  requestId,
                  provider: aiProviderRef.current,
                  model: aiModelRef.current,
                  customCommand: aiCustomCommandRef.current,
                  cellType,
                  prefix,
                  suffix,
                  instruction,
                  priorCells: priorCellsRef.current,
                },
                {
                  onChunk: (text) => {
                    if (viewRef.current !== view) return;
                    view.dispatch({
                      effects: updateGhostEffect.of({
                        requestId,
                        text,
                        done: false,
                      }),
                    });
                  },
                  onDone: (res) => {
                    if (viewRef.current !== view) return;
                    if (res.ok && res.text) {
                      view.dispatch({
                        effects: updateGhostEffect.of({
                          requestId,
                          text: res.text,
                          done: true,
                        }),
                      });
                    } else if (res.error) {
                      view.dispatch({
                        effects: errorGhostEffect.of({
                          requestId,
                          message: res.error,
                        }),
                      });
                    } else {
                      view.dispatch({ effects: clearGhostEffect.of() });
                    }
                  },
                }
              );
            },
          })
        : [];

    const state = EditorState.create({
      doc: value,
      extensions: [
        langComp.of(langExt),
        uiComp.of(uiExts),
        lintComp.of(lintExts),
        debugComp.of(
          cellType === "py"
            ? createDebugGutterExtension(breakpoints, pausedLine, (ln) =>
                onToggleBreakpointRef.current?.(ln)
              )
            : []
        ),
        ghostExt,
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
        syntaxComp.of(syntaxHighlighting(getSyntaxHighlight(syntaxTheme, uiTheme))),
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
      if (cellType === "py" || cellType === "sql") {
        const g = view.state.field(ghostStateField, false);
        if (g?.requestId) {
          cancelAiSuggestion(g.requestId);
        }
      }
      view.destroy();
      viewRef.current = null;
    };
  }, [cellType]);

  // Open the 1-line inline prompt box when the cell header's ✦ button is clicked
  useEffect(() => {
    if (aiPromptSignal === lastPromptSignalRef.current) return;
    lastPromptSignalRef.current = aiPromptSignal;
    const view = viewRef.current;
    if (!view || (cellType !== "py" && cellType !== "sql")) return;
    if (!aiEnabledRef.current || aiProviderRef.current === "off") return;
    const pos = view.hasFocus
      ? view.state.selection.main.head
      : view.state.doc.length;
    view.focus();
    view.dispatch({ effects: openPromptEffect.of(pos) });
  }, [aiPromptSignal, cellType]);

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

  // Re-run linter when strict mode or preceding notebook symbols change
  useEffect(() => {
    const view = viewRef.current;
    if (!view || cellType !== "py") return;
    view.dispatch({
      effects: lintCompartmentRef.current.reconfigure([
        makePythonLinter(lintStrictRef, knownSymbolsRef),
        lintGutter(),
        pythonHoverTooltip,
      ]),
    });
  }, [cellType, lintStrict, knownSymbolsKey]);

  // Live 0ms syntax theme swap without recreating the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: syntaxCompartmentRef.current.reconfigure(
        syntaxHighlighting(getSyntaxHighlight(syntaxTheme, uiTheme))
      ),
    });
  }, [syntaxTheme, uiTheme]);

  // Update breakpoint gutter & active debug line without recreating the editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view || cellType !== "py") return;
    view.dispatch({
      effects: debugCompartmentRef.current.reconfigure(
        createDebugGutterExtension(breakpoints, pausedLine, (ln) =>
          onToggleBreakpointRef.current?.(ln)
        )
      ),
    });
  }, [cellType, breakpointsKey, pausedLine]);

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
