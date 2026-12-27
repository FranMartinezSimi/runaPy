import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { Play, RotateCw, TerminalSquare, X } from "lucide-react";
import { useI18n } from "../lib/i18nContext";
import type { ThemeId } from "../types";

interface Props {
  visible: boolean;
  height: number;
  workspaceDir: string;
  theme: ThemeId;
  fontFamily?: string;
  fontSize?: number;
  aiLaunchLabel?: string | null;
  aiLaunchCmd?: string | null;
  onResizeStart: (e: React.MouseEvent) => void;
  onClose: () => void;
}

function getXtermTheme(theme: ThemeId) {
  switch (theme) {
    case "light":
      return {
        background: "#ffffff",
        foreground: "#09090b",
        cursor: "#b87920",
        selectionBackground: "rgba(184, 121, 32, 0.22)",
        black: "#18181b",
        red: "#dc2626",
        green: "#15803d",
        yellow: "#b87920",
        blue: "#2563eb",
        magenta: "#7c3aed",
        cyan: "#0e7490",
        white: "#e4e4e7",
      };
    case "dracula":
      return {
        background: "#21222C",
        foreground: "#F8F8F2",
        cursor: "#BD93F9",
        selectionBackground: "rgba(189, 147, 249, 0.28)",
        black: "#21222C",
        red: "#FF5555",
        green: "#50FA7B",
        yellow: "#F1FA8C",
        blue: "#BD93F9",
        magenta: "#FF79C6",
        cyan: "#8BE9FD",
        white: "#F8F8F2",
      };
    case "tokyo-night":
      return {
        background: "#16161E",
        foreground: "#C0CAF5",
        cursor: "#7AA2F7",
        selectionBackground: "rgba(122, 162, 247, 0.26)",
        black: "#15161E",
        red: "#F7768E",
        green: "#9ECE6A",
        yellow: "#E0AF68",
        blue: "#7AA2F7",
        magenta: "#BB9AF7",
        cyan: "#7DCFFF",
        white: "#A9B1D6",
      };
    case "nord":
      return {
        background: "#242933",
        foreground: "#ECEFF4",
        cursor: "#88C0D0",
        selectionBackground: "rgba(136, 192, 208, 0.25)",
        black: "#3B4252",
        red: "#BF616A",
        green: "#A3BE8C",
        yellow: "#EBCB8B",
        blue: "#81A1C1",
        magenta: "#B48EAD",
        cyan: "#88C0D0",
        white: "#E5E9F0",
      };
    case "monokai":
      return {
        background: "#1E1F1C",
        foreground: "#F8F8F2",
        cursor: "#A6E22E",
        selectionBackground: "rgba(166, 226, 46, 0.24)",
        black: "#272822",
        red: "#F92672",
        green: "#A6E22E",
        yellow: "#E6DB74",
        blue: "#66D9EF",
        magenta: "#AE81FF",
        cyan: "#66D9EF",
        white: "#F8F8F2",
      };
    case "gruvbox":
      return {
        background: "#1D2021",
        foreground: "#EBDBB2",
        cursor: "#FABD2F",
        selectionBackground: "rgba(250, 189, 47, 0.24)",
        black: "#282828",
        red: "#FB4934",
        green: "#B8BB26",
        yellow: "#FABD2F",
        blue: "#83A598",
        magenta: "#D3869B",
        cyan: "#8EC07C",
        white: "#EBDBB2",
      };
    case "catppuccin":
      return {
        background: "#181825",
        foreground: "#CDD6F4",
        cursor: "#CBA6F7",
        selectionBackground: "rgba(203, 166, 247, 0.25)",
        black: "#45475A",
        red: "#F38BA8",
        green: "#A6E3A1",
        yellow: "#F9E2AF",
        blue: "#89B4FA",
        magenta: "#CBA6F7",
        cyan: "#94E2D5",
        white: "#BAC2DE",
      };
    case "solarized-dark":
      return {
        background: "#00212B",
        foreground: "#93A1A1",
        cursor: "#2AA198",
        selectionBackground: "rgba(38, 139, 210, 0.28)",
        black: "#073642",
        red: "#DC322F",
        green: "#859900",
        yellow: "#B58900",
        blue: "#268BD2",
        magenta: "#D33682",
        cyan: "#2AA198",
        white: "#EEE8D5",
      };
    default:
      return {
        background: theme === "midnight" ? "#05070B" : "#0e0e11",
        foreground: "#fafafa",
        cursor: "#d99b43",
        selectionBackground: "rgba(217, 155, 67, 0.28)",
        black: "#18181b",
        red: "#ef4444",
        green: "#22c55e",
        yellow: "#d99b43",
        blue: "#60a5fa",
        magenta: "#c084fc",
        cyan: "#38bdf8",
        white: "#e4e4e7",
      };
  }
}

function resolveTerminalFontFamily(preferred?: string): string {
  const fallback =
    "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  if (preferred && preferred.trim()) {
    return `'${preferred.trim()}', ${fallback}`;
  }
  if (typeof window === "undefined") return fallback;
  const raw =
    getComputedStyle(document.documentElement)
      .getPropertyValue("--terminal-font-family")
      .trim() ||
    getComputedStyle(document.documentElement)
      .getPropertyValue("--editor-font-family")
      .trim();
  if (!raw || raw.includes("var(")) return fallback;
  return raw;
}

export function TerminalPanel({
  visible,
  height,
  workspaceDir,
  theme,
  fontFamily,
  fontSize = 12,
  aiLaunchLabel,
  aiLaunchCmd,
  onResizeStart,
  onClose,
}: Props) {
  const { t } = useI18n();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const spawnedRef = useRef<boolean>(false);
  const exitedRef = useRef<boolean>(false);
  const cwdRef = useRef<string>(workspaceDir);
  const themeRef = useRef<ThemeId>(theme);
  const [hasOpened, setHasOpened] = useState(false);
  const [exited, setExited] = useState(false);

  cwdRef.current = workspaceDir;
  themeRef.current = theme;
  exitedRef.current = exited;

  useEffect(() => {
    if (visible && !hasOpened) {
      setHasOpened(true);
    }
  }, [visible, hasOpened]);

  const spawnShell = async () => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    setExited(false);
    exitedRef.current = false;
    try {
      fit.fit();
    } catch {
      // ignore if hidden
    }
    const cols = Math.max(20, term.cols || 80);
    const rows = Math.max(4, term.rows || 18);
    try {
      await invoke("pty_spawn", {
        cols,
        rows,
        cwd: cwdRef.current || null,
      });
      spawnedRef.current = true;
      requestAnimationFrame(() => term.focus());
    } catch (e) {
      term.writeln(
        `\r\n\x1b[31m${t("terminal.spawnError", { err: String(e) })}\x1b[0m`
      );
    }
  };

  // Lazy-initialize xterm ONLY once the terminal panel is actually visible (never inside display:none)
  useEffect(() => {
    if (!hasOpened || !hostRef.current) return;
    let cancelled = false;
    let initRafId = 0;
    let resizeRafId = 0;
    let unlistenData: (() => void) | null = null;
    let unlistenExit: (() => void) | null = null;
    let dataDisp: { dispose: () => void } | null = null;
    let binDisp: { dispose: () => void } | null = null;
    let decrqmAnsiDisp: { dispose: () => void } | null = null;
    let decrqmDecDisp: { dispose: () => void } | null = null;
    let ro: ResizeObserver | null = null;
    let term: Terminal | null = null;

    initRafId = requestAnimationFrame(() => {
      if (cancelled || !hostRef.current) return;
      const instance = new Terminal({
        fontFamily: resolveTerminalFontFamily(fontFamily),
        fontSize,
        lineHeight: 1.35,
        cursorBlink: true,
        scrollback: 5000,
        theme: getXtermTheme(themeRef.current),
      });
      const fit = new FitAddon();
      instance.loadAddon(fit);
      instance.open(hostRef.current);

      // Spec-compliant DECRQM (CSI Ps $ p / CSI ? Ps $ p) handlers so TUIs (agy, claude, vim, zsh)
      // never trip @xterm/xterm@6.0.0's internal requestMode parser path.
      const replyDecrpm = (ansi: boolean, params: (number | number[])[]) => {
        const raw = params[0];
        const mode = Array.isArray(raw) ? raw[0] ?? 0 : raw ?? 0;
        const m = instance.modes;
        let status = 0; // 0=not recognized, 1=set, 2=reset, 3=permanently set, 4=permanently reset
        if (ansi) {
          if (mode === 2) status = 4;
          else if (mode === 4) status = m.insertMode ? 1 : 2;
          else if (mode === 12) status = 3;
          else if (mode === 20) status = 2;
        } else {
          if (mode === 1) status = m.applicationCursorKeysMode ? 1 : 2;
          else if (mode === 6) status = m.originMode ? 1 : 2;
          else if (mode === 7) status = m.wraparoundMode ? 1 : 2;
          else if (mode === 12) status = instance.options.cursorBlink ? 1 : 2;
          else if (mode === 25) status = 1;
          else if (mode === 66) status = m.applicationKeypadMode ? 1 : 2;
          else if (mode === 1000) status = m.mouseTrackingMode === "vt200" ? 1 : 2;
          else if (mode === 1002) status = m.mouseTrackingMode === "drag" ? 1 : 2;
          else if (mode === 1003) status = m.mouseTrackingMode === "any" ? 1 : 2;
          else if (mode === 1004) status = m.sendFocusMode ? 1 : 2;
          else if (mode === 1006) status = 2;
          else if (mode === 1049) status = instance.buffer.active === instance.buffer.alternate ? 1 : 2;
          else if (mode === 2004) status = m.bracketedPasteMode ? 1 : 2;
          else if (mode === 2026) status = m.synchronizedOutputMode ? 1 : 2;
        }
        const seq = `\x1b[${ansi ? "" : "?"}${mode};${status}$y`;
        invoke("pty_write", { data: seq }).catch(() => {});
        return true;
      };
      decrqmAnsiDisp = instance.parser.registerCsiHandler(
        { intermediates: "$", final: "p" },
        (params) => replyDecrpm(true, params)
      );
      decrqmDecDisp = instance.parser.registerCsiHandler(
        { prefix: "?", intermediates: "$", final: "p" },
        (params) => replyDecrpm(false, params)
      );

      term = instance;
      termRef.current = instance;
      fitRef.current = fit;

      dataDisp = instance.onData((data) => {
        if (exitedRef.current) {
          if (data === "\r" || data === "\n") {
            instance.clear();
            void spawnShell();
          }
          return;
        }
        invoke("pty_write", { data }).catch((err) => {
          console.error("pty_write failed:", err);
        });
      });

      binDisp = instance.onBinary((data) => {
        if (!exitedRef.current) {
          invoke("pty_write", { data }).catch(() => {});
        }
      });

      ro = new ResizeObserver(() => {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = requestAnimationFrame(() => {
          if (
            cancelled ||
            !hostRef.current ||
            hostRef.current.offsetHeight === 0 ||
            hostRef.current.offsetWidth === 0
          ) {
            return;
          }
          try {
            fit.fit();
            if (spawnedRef.current) {
              invoke("pty_resize", {
                cols: instance.cols,
                rows: instance.rows,
              }).catch(() => {});
            }
          } catch {
            // ignore
          }
        });
      });
      ro.observe(hostRef.current);

      void (async () => {
        try {
          const [fnData, fnExit] = await Promise.all([
            listen<string>("pty-data", (ev) => {
              if (!cancelled) instance.write(ev.payload);
            }),
            listen("pty-exit", () => {
              if (!cancelled) {
                setExited(true);
                exitedRef.current = true;
                instance.writeln(
                  `\r\n\x1b[90m[${t("terminal.exited")} — ${t("terminal.restartTitle")}]\x1b[0m`
                );
              }
            }),
          ]);
          if (cancelled) {
            fnData();
            fnExit();
            return;
          }
          unlistenData = fnData;
          unlistenExit = fnExit;
          await spawnShell();
        } catch (err) {
          if (!cancelled) {
            instance.writeln(
              `\r\n\x1b[31m${t("terminal.spawnError", { err: String(err) })}\x1b[0m`
            );
          }
        }
      })();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(initRafId);
      cancelAnimationFrame(resizeRafId);
      ro?.disconnect();
      dataDisp?.dispose();
      binDisp?.dispose();
      decrqmAnsiDisp?.dispose();
      decrqmDecDisp?.dispose();
      unlistenData?.();
      unlistenExit?.();
      invoke("pty_kill").catch(() => {});
      term?.dispose();
      termRef.current = null;
      fitRef.current = null;
      spawnedRef.current = false;
    };
  }, [hasOpened]);

  // Update theme, font family, and font size live
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = getXtermTheme(theme);
    }
  }, [theme]);

  useEffect(() => {
    if (!termRef.current) return;
    termRef.current.options.fontFamily = resolveTerminalFontFamily(fontFamily);
    termRef.current.options.fontSize = fontSize;
    if (fitRef.current && visible) {
      try {
        fitRef.current.fit();
        invoke("pty_resize", {
          cols: termRef.current.cols,
          rows: termRef.current.rows,
        }).catch(() => {});
      } catch {
        // ignore
      }
    }
  }, [fontFamily, fontSize, visible]);

  // Fit + focus whenever terminal is re-shown
  useEffect(() => {
    if (!visible || !spawnedRef.current) return;
    const raf = requestAnimationFrame(() => {
      if (fitRef.current && termRef.current) {
        try {
          fitRef.current.fit();
          invoke("pty_resize", {
            cols: termRef.current.cols,
            rows: termRef.current.rows,
          }).catch(() => {});
          termRef.current.focus();
        } catch {
          // ignore
        }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [visible]);

  const shortDir = workspaceDir
    ? workspaceDir.split(/[\\/]/).filter(Boolean).slice(-2).join("/")
    : "~";

  const handleLaunchAiInTerminal = async () => {
    if (!aiLaunchCmd) return;
    if (!spawnedRef.current || exited) {
      await spawnShell();
    }
    invoke("pty_write", { data: `${aiLaunchCmd}\r` }).catch(() => {});
    termRef.current?.focus();
  };

  if (!hasOpened && !visible) {
    return null;
  }

  return (
    <div
      className="terminal-dock"
      style={
        visible
          ? { height: `${height}px` }
          : {
              height: 0,
              minHeight: 0,
              overflow: "hidden",
              visibility: "hidden",
              borderTop: "none",
              pointerEvents: "none",
            }
      }
    >
      <div
        className="terminal-resize-handle"
        onMouseDown={onResizeStart}
        title={t("terminal.resizeTitle")}
      />
      <div className="terminal-header">
        <div className="terminal-header-left">
          <TerminalSquare size={13} />
          <span className="terminal-title">{t("terminal.title")}</span>
          <span className="terminal-cwd" title={workspaceDir}>
            {shortDir}
          </span>
          {exited && (
            <span className="terminal-status-exited">{t("terminal.exited")}</span>
          )}
        </div>
        <div className="terminal-header-right">
          {aiLaunchLabel && aiLaunchCmd && (
            <button
              className="terminal-ai-btn"
              title={t("terminal.launchAiTitle", {
                label: aiLaunchLabel,
                cmd: aiLaunchCmd,
              })}
              onClick={() => void handleLaunchAiInTerminal()}
            >
              <Play size={10} />
              <span>{aiLaunchLabel}</span>
            </button>
          )}
          <button
            className="terminal-icon-btn"
            title={t("terminal.restartTitle")}
            onClick={() => {
              termRef.current?.clear();
              void spawnShell();
            }}
          >
            <RotateCw size={12} />
          </button>
          <button
            className="terminal-icon-btn"
            title={t("terminal.hideTitle")}
            onClick={onClose}
          >
            <X size={13} />
          </button>
        </div>
      </div>
      <div
        className="terminal-body"
        ref={hostRef}
        onMouseDown={() => termRef.current?.focus()}
        onClick={() => termRef.current?.focus()}
      />
    </div>
  );
}
