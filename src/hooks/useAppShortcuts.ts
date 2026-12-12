import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";

export interface AppMenuHandlers {
  new: () => void;
  open_folder: () => void;
  open_file: () => void;
  save: () => void;
  save_as: () => void;
  export_ipynb: () => void;
  export_html: () => void;
  toggle_sidebar: () => void;
  toggle_terminal: () => void;
  close_tab: () => void;
  view_code: () => void;
  view_both: () => void;
  view_result: () => void;
}

export function useAppShortcuts(handlers: AppMenuHandlers) {
  const menuHandlersRef = useRef<AppMenuHandlers>(handlers);
  menuHandlersRef.current = handlers;

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    listen<string>("menu-action", (event) => {
      const action = event.payload as keyof AppMenuHandlers;
      menuHandlersRef.current[action]?.();
    })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        menuHandlersRef.current.toggle_terminal();
        return;
      }

      // Let Ctrl+<key> (Ctrl+W, Ctrl+B, Ctrl+N, Ctrl+S, Ctrl+O, Ctrl+C) reach the PTY shell
      const target = e.target as HTMLElement | null;
      const inTerminal = Boolean(target?.closest?.(".terminal-dock"));
      if (inTerminal && e.ctrlKey && !e.metaKey) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === "s") {
        e.preventDefault();
        if (e.shiftKey) {
          menuHandlersRef.current.save_as();
        } else {
          menuHandlersRef.current.save();
        }
      } else if (mod && key === "o") {
        e.preventDefault();
        if (e.shiftKey) {
          menuHandlersRef.current.open_folder();
        } else {
          menuHandlersRef.current.open_file();
        }
      } else if (mod && key === "n") {
        e.preventDefault();
        menuHandlersRef.current.new();
      } else if (mod && key === "b") {
        e.preventDefault();
        menuHandlersRef.current.toggle_sidebar();
      } else if (mod && key === "w") {
        e.preventDefault();
        menuHandlersRef.current.close_tab();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
