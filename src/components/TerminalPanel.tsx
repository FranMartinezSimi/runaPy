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
  aiLaunchLabel?: string | null;
  aiLaunchCmd?: string | null;
  onResizeStart: (e: React.MouseEvent) => void;
  onClose: () => void;
}

function getXtermTheme(theme: ThemeId) {
  switch (theme) {
    case "light":
      return {
        background: "#F8FAFC",
        foreground: "#0F172A",
        cursor: "#2563EB",
        selectionBackground: "rgba(37, 99, 235, 0.22)",
        black: "#1E293B",
        red: "#DC2626",
        green: "#059669",
        yellow: "#D97706",
        blue: "#2563EB",
        magenta: "#7C3AED",
        cyan: "#0891B2",
        white: "#E2E8F0",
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
        background: theme === "midnight" ? "#05070B" : "#0B0E14",
        foreground: "#E2E8F0",
        cursor: "#38BDF8",
        selectionBackground: "rgba(59, 130, 246, 0.30)",
        black: "#1E2430",
        red: "#F87171",
        green: "#34D399",
        yellow: "#FBBF24",
        blue: "#60A5FA",
        magenta: "#C084FC",
        cyan: "#38BDF8",
        white: "#E2E8F0",
      };
  }
}

export function TerminalPanel({
  visible,
  height,
  workspaceDir,
  theme,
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
  const cwdRef = useRef<string>(workspaceDir);
  const [exited, setExited] = useState(false);

  cwdRef.current = workspaceDir;

  const spawnShell = async () => {
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;
    setExited(false);
    try {
      fit.fit();
    } catch {
      // ignore if hidden
    }
    const cols = term.cols || 80;
    const rows = term.rows || 18;
    try {
      await invoke("pty_spawn", {
        cols,
        rows,
        cwd: cwdRef.current || null,
      });
      spawnedRef.current = true;
      term.focus();
    } catch (e) {
      term.writeln(
        `\r\n\x1b[31m${t("terminal.spawnError", { err: String(e) })}\x1b[0m`
      );
    }
  };

  // Initialize xterm instance once
  useEffect(() => {
    if (!hostRef.current) return;
    const term = new Terminal({
      fontFamily:
        "var(--editor-font-family, 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace)",
      fontSize: 12,
      lineHeight: 1.35,
      cursorBlink: true,
      scrollback: 5000,
      theme: getXtermTheme(theme),
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);

    termRef.current = term;
    fitRef.current = fit;

    const dataDisp = term.onData((data) => {
      invoke("pty_write", { data }).catch(() => {});
    });

    let cancelled = false;
    let unlistenData: (() => void) | null = null;
    let unlistenExit: (() => void) | null = null;

    listen<string>("pty-data", (ev) => {
      if (!cancelled) term.write(ev.payload);
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenData = fn;
    });

    listen("pty-exit", () => {
      if (!cancelled) {
        setExited(true);
        term.writeln("\r\n\x1b[90m[Sesión terminada — presioná ↻ para reiniciar]\x1b[0m");
      }
    }).then((fn) => {
      if (cancelled) fn();
      else unlistenExit = fn;
    });

    let rafId = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!hostRef.current || hostRef.current.offsetHeight === 0) return;
        try {
          fit.fit();
          if (spawnedRef.current) {
            invoke("pty_resize", { cols: term.cols, rows: term.rows }).catch(() => {});
          }
        } catch {
          // ignore
        }
      });
    });
    ro.observe(hostRef.current);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      dataDisp.dispose();
      if (unlistenData) unlistenData();
      if (unlistenExit) unlistenExit();
      invoke("pty_kill").catch(() => {});
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      spawnedRef.current = false;
    };
  }, []);

  // Update theme live
  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme = getXtermTheme(theme);
    }
  }, [theme]);

  // Lazy spawn on first open, fit + focus on subsequent opens
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      if (!spawnedRef.current) {
        void spawnShell();
      } else if (fitRef.current && termRef.current) {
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
    }, 30);
    return () => clearTimeout(timer);
  }, [visible]);

  const shortDir = workspaceDir
    ? workspaceDir.split("/").filter(Boolean).slice(-2).join("/")
    : "~";

  const handleLaunchAiInTerminal = async () => {
    if (!aiLaunchCmd) return;
    if (!spawnedRef.current || exited) {
      await spawnShell();
    }
    invoke("pty_write", { data: `${aiLaunchCmd}\r` }).catch(() => {});
    termRef.current?.focus();
  };

  return (
    <div
      className="terminal-dock"
      style={{
        height: `${height}px`,
        display: visible ? "flex" : "none",
      }}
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
      <div className="terminal-body" ref={hostRef} />
    </div>
  );
}
