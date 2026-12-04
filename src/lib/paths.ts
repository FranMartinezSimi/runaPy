import type { CellType } from "../types";

/**
 * Computes a clean POSIX relative path from `fromDir` to `targetPath`.
 * Example: toRelativePath("/a/b/notebooks", "/a/b/datasets/creditcard.csv")
 *          -> "../datasets/creditcard.csv"
 */
export function toRelativePath(fromDir: string, targetPath: string): string {
  const normFrom = fromDir.replace(/\\/g, "/").replace(/\/+$/, "");
  const normTarget = targetPath.replace(/\\/g, "/");
  if (!normFrom) return normTarget;

  const fromParts = normFrom.split("/").filter(Boolean);
  const targetParts = normTarget.split("/").filter(Boolean);

  // If one is absolute and the other isn't, return target as-is
  if (normFrom.startsWith("/") !== normTarget.startsWith("/")) {
    return normTarget;
  }

  let common = 0;
  while (
    common < fromParts.length &&
    common < targetParts.length &&
    fromParts[common] === targetParts[common]
  ) {
    common++;
  }

  const up = Array(fromParts.length - common).fill("..");
  const down = targetParts.slice(common);
  const joined = [...up, ...down].join("/");
  return joined || ".";
}

/**
 * Builds the code or quoted path to insert into a cell when the user picks
 * or drops a file from Finder/Explorer.
 */
export function buildFileInsertContent(
  relPath: string,
  cellType: CellType,
  currentContent: string
): string {
  const trimmed = currentContent.trim();
  const ext = relPath.split(".").pop()?.toLowerCase() ?? "";

  if (!trimmed) {
    if (cellType === "sql") {
      return `SELECT * FROM '${relPath}' LIMIT 50`;
    }
    if (cellType === "py") {
      if (ext === "csv" || ext === "tsv") {
        return `df = pd.read_csv("${relPath}")\ndf`;
      }
      if (ext === "parquet") {
        return `df = pd.read_parquet("${relPath}")\ndf`;
      }
      if (ext === "xlsx" || ext === "xls") {
        return `df = pd.read_excel("${relPath}")\ndf`;
      }
      if (ext === "json") {
        return `df = pd.read_json("${relPath}")\ndf`;
      }
      return `file_path = "${relPath}"`;
    }
    return `[${relPath}](${relPath})`;
  }

  const quote = cellType === "sql" ? "'" : '"';
  const sep = currentContent.endsWith("\n") || currentContent.endsWith(" ") ? "" : "\n";
  return `${currentContent}${sep}${quote}${relPath}${quote}`;
}
