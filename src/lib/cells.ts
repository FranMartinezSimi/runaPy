import type { AppSettings, CellModel, CellType, ExecutionResult } from "../types";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function getImages(res?: ExecutionResult): string[] {
  if (!res) return [];
  if (res.images_png_base64 && res.images_png_base64.length > 0) {
    return res.images_png_base64;
  }
  return res.image_png_base64 ? [res.image_png_base64] : [];
}

export function computeCellHash(
  cell: CellModel,
  sampleMode: boolean,
  settings: AppSettings
): string {
  const key = `${cell.cell_type}|${cell.out_var ?? ""}|${sampleMode ? settings.sampleLimit : 0}|${settings.sqlOutputFormat}|${cell.content}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function isCellStale(
  cell: CellModel,
  sampleMode: boolean,
  settings: AppSettings
): boolean {
  if (cell.cell_type === "md") return false;
  if (cell.status !== "fresh") return true;
  return cell.lastRunHash !== computeCellHash(cell, sampleMode, settings);
}

export interface CreateEmptyCellOptions {
  id?: string;
  cellCount?: number;
  initialContent?: string;
  outVar?: string;
}

export function createEmptyCell(
  cellType: CellType,
  options: CreateEmptyCellOptions = {}
): CellModel {
  const id = options.id ?? `c${Date.now().toString(36).slice(-5)}`;
  const nextNumber = (options.cellCount ?? 0) + 1;
  return {
    id,
    cell_type: cellType,
    out_var: cellType === "sql" ? (options.outVar ?? `tabla_${nextNumber}`) : undefined,
    content:
      options.initialContent ??
      (cellType === "md"
        ? "## Nueva sección\nNotas del análisis."
        : cellType === "sql"
          ? "SELECT 1"
          : ""),
    status: cellType === "md" ? "fresh" : "stale",
    editingMd: cellType === "md",
  };
}

export function createBlankDocumentCells(): CellModel[] {
  return [
    {
      id: "c1",
      cell_type: "md",
      content: "# Nuevo análisis\nDescripción del objetivo.",
      status: "fresh",
      editingMd: false,
    },
    {
      id: "c2",
      cell_type: "py",
      content: "",
      status: "idle",
    },
  ];
}
