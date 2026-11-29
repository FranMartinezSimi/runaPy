import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  SETTINGS_KEY,
} from "../settings";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("settings helpers", () => {
  it("uses the expected localStorage key", () => {
    expect(SETTINGS_KEY).toBe("pyworkbench_settings");
  });

  it("returns DEFAULT_SETTINGS when storage is empty or unavailable", () => {
    expect(loadSettings(createMemoryStorage())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("merges partial stored settings safely over DEFAULT_SETTINGS", () => {
    const storage = createMemoryStorage({
      [SETTINGS_KEY]: JSON.stringify({
        theme: "dracula",
        editorFontSize: 14,
        autoSaveOnRun: true,
      }),
    });

    const loaded = loadSettings(storage);
    expect(loaded).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "dracula",
      editorFontSize: 14,
      autoSaveOnRun: true,
    });
  });

  it("falls back to DEFAULT_SETTINGS when stored JSON is malformed or non-object", () => {
    expect(
      loadSettings(createMemoryStorage({ [SETTINGS_KEY]: "{not-valid-json" }))
    ).toEqual(DEFAULT_SETTINGS);
    expect(
      loadSettings(createMemoryStorage({ [SETTINGS_KEY]: "null" }))
    ).toEqual(DEFAULT_SETTINGS);
    expect(
      loadSettings(createMemoryStorage({ [SETTINGS_KEY]: "[1,2,3]" }))
    ).toEqual(DEFAULT_SETTINGS);
  });

  it("falls back safely when storage.getItem throws", () => {
    const brokenStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(loadSettings(brokenStorage)).toEqual(DEFAULT_SETTINGS);
  });

  it("persists settings via saveSettings and ignores storage write errors", () => {
    const storage = createMemoryStorage();
    const custom = { ...DEFAULT_SETTINGS, theme: "nord" as const, sampleLimit: 10000 };
    saveSettings(custom, storage);
    expect(loadSettings(storage)).toEqual(custom);

    const brokenWriter = {
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(() => saveSettings(custom, brokenWriter)).not.toThrow();
  });
});
