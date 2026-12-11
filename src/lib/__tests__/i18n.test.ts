import { describe, expect, it } from "vitest";
import { EN, ES, translate, type I18nKey } from "../i18n";

function extractPlaceholders(s: string): string[] {
  return Array.from(s.matchAll(/\{([a-zA-Z0-9_]+)\}/g))
    .map((m) => m[1])
    .sort();
}

describe("i18n dictionaries", () => {
  it("has exact 1:1 key parity and non-empty values between EN and ES", () => {
    const enKeys = Object.keys(EN).sort();
    const esKeys = Object.keys(ES).sort();
    expect(esKeys).toEqual(enKeys);

    for (const k of enKeys as I18nKey[]) {
      expect(EN[k].trim().length, `EN[${k}] should not be empty`).toBeGreaterThan(0);
      expect(ES[k].trim().length, `ES[${k}] should not be empty`).toBeGreaterThan(0);
    }
  });

  it("keeps identical interpolation placeholders across EN and ES", () => {
    for (const k of Object.keys(EN) as I18nKey[]) {
      expect(
        extractPlaceholders(ES[k]),
        `Placeholder mismatch for key '${k}'`
      ).toEqual(extractPlaceholders(EN[k]));
    }
  });

  it("interpolates variables cleanly in both languages", () => {
    expect(translate("en", "cells.hint", { count: 12 })).toBe(
      "12 cells · Shift+Enter runs & advances"
    );
    expect(translate("es", "cells.hint", { count: 12 })).toBe(
      "12 celdas · Shift+Enter corre y avanza"
    );
    expect(
      translate("en", "inspector.rowsRange", { from: 1, to: 10, total: "500" })
    ).toBe("Rows 1–10 of 500");
  });
});
