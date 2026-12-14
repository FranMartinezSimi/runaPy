import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface ExternalFileChange {
  path: string;
  mtime: number;
}

interface UseExternalFileWatchOptions {
  docPath: string | null;
  onReloadFromDisk: (path: string) => Promise<void>;
}

/**
 * Watches the active document's disk mtime on window focus and at a lightweight
 * 2.5s interval. Never overwrites user edits automatically; surfaces a
 * non-destructive banner so the user can reload or keep their in-memory buffer.
 */
export function useExternalFileWatch({
  docPath,
  onReloadFromDisk,
}: UseExternalFileWatchOptions) {
  const knownMtimeRef = useRef<number | null>(null);
  const trackedPathRef = useRef<string | null>(null);
  const [externalChange, setExternalChange] =
    useState<ExternalFileChange | null>(null);

  const syncDiskMtime = useCallback(async (path?: string | null) => {
    const target = path ?? trackedPathRef.current;
    if (!target) {
      knownMtimeRef.current = null;
      setExternalChange(null);
      return;
    }
    try {
      const mtime = await invoke<number | null>("get_file_mtime", {
        path: target,
      });
      if (trackedPathRef.current === target) {
        knownMtimeRef.current = mtime;
        setExternalChange(null);
      }
    } catch {
      // ignore transient FS errors
    }
  }, []);

  useEffect(() => {
    trackedPathRef.current = docPath;
    knownMtimeRef.current = null;
    setExternalChange(null);
    if (!docPath) return;

    let cancelled = false;

    const checkOnce = async (isInitial: boolean) => {
      try {
        const mtime = await invoke<number | null>("get_file_mtime", {
          path: docPath,
        });
        if (cancelled || trackedPathRef.current !== docPath) return;
        if (mtime === null) return;
        if (isInitial || knownMtimeRef.current === null) {
          knownMtimeRef.current = mtime;
          return;
        }
        if (mtime > knownMtimeRef.current) {
          setExternalChange({ path: docPath, mtime });
        }
      } catch {
        // ignore transient FS errors
      }
    };

    void checkOnce(true);
    const interval = window.setInterval(() => {
      void checkOnce(false);
    }, 2500);
    const onFocus = () => {
      void checkOnce(false);
    };
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [docPath]);

  const dismissExternalChange = useCallback(() => {
    if (externalChange) {
      knownMtimeRef.current = externalChange.mtime;
    }
    setExternalChange(null);
  }, [externalChange]);

  const reloadExternalChange = useCallback(async () => {
    if (!externalChange) return;
    const { path, mtime } = externalChange;
    knownMtimeRef.current = mtime;
    setExternalChange(null);
    await onReloadFromDisk(path);
    await syncDiskMtime(path);
  }, [externalChange, onReloadFromDisk, syncDiskMtime]);

  return {
    externalChange,
    syncDiskMtime,
    dismissExternalChange,
    reloadExternalChange,
  };
}
