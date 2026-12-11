import { describe, expect, it } from "vitest";
import {
  extractMissingPackage,
  PYPI_ALIASES,
  resolvePypiPackage,
} from "../pypi";
import type { ExecutionResult } from "../../types";

function makeErrorResult(overrides: Partial<ExecutionResult>): ExecutionResult {
  return {
    ok: false,
    kind: "empty",
    duration_ms: 5,
    stdout: "",
    stderr: "",
    error_type: "ModuleNotFoundError",
    ...overrides,
  };
}

describe("pypi helpers", () => {
  it("resolves well-known PyPI aliases", () => {
    expect(resolvePypiPackage("sklearn")).toBe("scikit-learn");
    expect(resolvePypiPackage("cv2")).toBe("opencv-python");
    expect(resolvePypiPackage("PIL")).toBe("pillow");
    expect(resolvePypiPackage("yaml")).toBe("pyyaml");
    expect(resolvePypiPackage("bs4")).toBe("beautifulsoup4");
    expect(PYPI_ALIASES.skimage).toBe("scikit-image");
    expect(PYPI_ALIASES.Bio).toBe("biopython");
  });

  it("returns the root module unchanged when no alias exists", () => {
    expect(resolvePypiPackage("seaborn")).toBe("seaborn");
    expect(resolvePypiPackage("plotly.express")).toBe("plotly");
  });

  it("resolves aliased submodules to their root PyPI package", () => {
    expect(resolvePypiPackage("sklearn.ensemble.forest")).toBe("scikit-learn");
    expect(resolvePypiPackage("PIL.Image")).toBe("pillow");
  });

  it("extracts package name from ModuleNotFoundError with single quotes and submodules", () => {
    const res = makeErrorResult({
      error_msg: "No module named 'foo.bar'",
    });
    expect(extractMissingPackage(res)).toBe("foo");
  });

  it("extracts and maps aliased package from double-quoted error message", () => {
    const res = makeErrorResult({
      error_msg: 'No module named "sklearn.metrics"',
    });
    expect(extractMissingPackage(res)).toBe("scikit-learn");
  });

  it("falls back to traceback when error_msg is empty", () => {
    const res = makeErrorResult({
      error_msg: "",
      traceback:
        "Traceback (most recent call last):\n  File '<cell>', line 1\nModuleNotFoundError: No module named 'cv2'",
    });
    expect(extractMissingPackage(res)).toBe("opencv-python");
  });

  it("returns null for ok results, undefined, or non-ModuleNotFoundError", () => {
    expect(extractMissingPackage(undefined)).toBeNull();
    expect(
      extractMissingPackage({
        ok: true,
        kind: "empty",
        duration_ms: 1,
        stdout: "",
        stderr: "",
      })
    ).toBeNull();
    expect(
      extractMissingPackage(
        makeErrorResult({
          error_type: "ValueError",
          error_msg: "No module named 'sklearn'",
        })
      )
    ).toBeNull();
    expect(
      extractMissingPackage(
        makeErrorResult({
          error_msg: "unexpected import failure",
        })
      )
    ).toBeNull();
  });

  it("ignores local .py workspace modules instead of suggesting PyPI install", () => {
    const err = makeErrorResult({ error_msg: "No module named 'config'" });
    expect(extractMissingPackage(err, ["config.py", "main.py"])).toBeNull();
    expect(extractMissingPackage(err, ["other.py"])).toBe("config");
  });
});
