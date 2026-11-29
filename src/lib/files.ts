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

export function buildDatasetVarHint(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_]/g, "_");
}
