import type { WorkspaceFile } from "../types";

export type FileGroupCategory = "dataset" | "document" | "export";

export interface FileGroup {
  category: FileGroupCategory;
  label: string;
  files: WorkspaceFile[];
}

export const FILE_GROUP_ORDER: readonly FileGroupCategory[] = [
  "dataset",
  "document",
  "export",
] as const;

export const FILE_GROUP_LABELS: Record<FileGroupCategory, string> = {
  dataset: "DATASETS",
  document: "DOCUMENTOS",
  export: "EXPORTADOS",
};

export function compareFileNamesNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

export function sortWorkspaceFilesNatural(
  files: readonly WorkspaceFile[]
): WorkspaceFile[] {
  return [...files].sort((a, b) => compareFileNamesNatural(a.name, b.name));
}

export function groupWorkspaceFiles(
  files: readonly WorkspaceFile[]
): FileGroup[] {
  return FILE_GROUP_ORDER.map((category) => ({
    category,
    label: FILE_GROUP_LABELS[category],
    files: sortWorkspaceFilesNatural(
      files.filter((f) => f.category === category)
    ),
  }));
}

export function getFileBaseName(nameOrPath: string): string {
  const parts = nameOrPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? nameOrPath;
}

export function isPathInsideDir(filePath: string, rootDir: string): boolean {
  if (!filePath || !rootDir) return false;
  const normFile = filePath.replace(/\\/g, "/").replace(/\/+$/, "");
  const normRoot = rootDir.replace(/\\/g, "/").replace(/\/+$/, "");
  if (!normRoot) return false;
  return normFile === normRoot || normFile.startsWith(`${normRoot}/`);
}

export function buildDatasetVarHint(fileName: string): string {
  const base = getFileBaseName(fileName);
  return base.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_]/g, "_");
}
