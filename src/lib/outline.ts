import type { CellModel } from "../types";

export interface OutlineEntry {
  cell: CellModel;
  index: number;
  label: string;
  isHeading: boolean;
  isProse: boolean;
  indentLevel: number;
  badge: "PY" | "SQL" | null;
}

export function buildOutlineItems(cells: CellModel[]): OutlineEntry[] {
  let currentSectionDepth = 0;
  return cells.map((cell, index) => {
    const lines = cell.content
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const first = lines[0] ?? "";

    if (cell.cell_type === "md") {
      const headingMatch = first.match(/^(#{1,3})\s+(.+)/);
      if (headingMatch) {
        const level = headingMatch[1].length; // 1, 2, 3
        currentSectionDepth = level;
        const cleanTitle = headingMatch[2]
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/[*_`~#]/g, "")
          .trim();
        return {
          cell,
          index,
          label: cleanTitle || "(Título vacío)",
          isHeading: true,
          isProse: false,
          indentLevel: level - 1,
          badge: null,
        };
      }
      const cleanProse = first
        .replace(/<[^>]+>/g, " ")
        .replace(/[*_`~>]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return {
        cell,
        index,
        label: cleanProse || "(Markdown vacío)",
        isHeading: false,
        isProse: true,
        indentLevel: Math.min(currentSectionDepth, 2),
        badge: null,
      };
    }

    if (cell.cell_type === "sql") {
      let label = cell.out_var?.trim() || "";
      if (!label) {
        const commentLine = lines.find(
          (l) =>
            l.startsWith("--") && l.replace(/^--+\s*/, "").trim().length > 0
        );
        label = commentLine
          ? commentLine.replace(/^--+\s*/, "").trim()
          : first || "(SQL vacío)";
      }
      return {
        cell,
        index,
        label,
        isHeading: false,
        isProse: false,
        indentLevel: Math.min(currentSectionDepth, 2),
        badge: "SQL",
      };
    }

    // Python: prioriza # comentario descriptivo, def/class, o primera línea útil
    let label = "";
    const meaningfulComment = lines.find(
      (l) =>
        l.startsWith("#") &&
        !/^#\s*[=\-*_]{3,}\s*$/.test(l) &&
        l.replace(/^#+\s*/, "").trim().length > 0
    );
    if (meaningfulComment && lines[0] === meaningfulComment) {
      label = meaningfulComment.replace(/^#+\s*/, "").trim();
    } else {
      const defMatch = lines
        .map((l) => l.match(/^(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)/))
        .find(Boolean);
      if (defMatch) {
        label =
          defMatch[1] === "def"
            ? `def ${defMatch[2]}()`
            : `class ${defMatch[2]}`;
      } else {
        label = first || "(Python vacío)";
      }
    }

    return {
      cell,
      index,
      label,
      isHeading: false,
      isProse: false,
      indentLevel: Math.min(currentSectionDepth, 2),
      badge: "PY",
    };
  });
}
