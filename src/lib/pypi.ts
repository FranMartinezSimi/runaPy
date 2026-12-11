import type { ExecutionResult } from "../types";

export const PYPI_ALIASES: Record<string, string> = {
  sklearn: "scikit-learn",
  cv2: "opencv-python",
  PIL: "pillow",
  bs4: "beautifulsoup4",
  yaml: "pyyaml",
  dateutil: "python-dateutil",
  skimage: "scikit-image",
  Bio: "biopython",
};

const PYPI_ALIASES_LOWER: Record<string, string> = Object.fromEntries(
  Object.entries(PYPI_ALIASES).map(([k, v]) => [k.toLowerCase(), v])
);

export function resolvePypiPackage(moduleName: string): string {
  const rootMod = moduleName.trim().split(".")[0].trim();
  if (!rootMod) return "";
  return (
    PYPI_ALIASES[rootMod] ??
    PYPI_ALIASES_LOWER[rootMod.toLowerCase()] ??
    rootMod
  );
}

export function extractMissingPackage(
  res?: ExecutionResult,
  workspaceFileNames?: string[]
): string | null {
  if (!res || res.ok || res.error_type !== "ModuleNotFoundError") return null;
  const localModules = new Set(
    (workspaceFileNames ?? [])
      .filter((n) => n.toLowerCase().endsWith(".py"))
      .map((n) => n.slice(0, -3).toLowerCase())
  );
  for (const text of [res.error_msg, res.traceback]) {
    if (!text) continue;
    const m = text.match(/No module named ['"]([^'"]+)['"]/);
    if (m) {
      const rootMod = m[1].trim().split(".")[0].trim().toLowerCase();
      if (rootMod && localModules.has(rootMod)) {
        return null;
      }
      const pkg = resolvePypiPackage(m[1]);
      return pkg || null;
    }
  }
  return null;
}
