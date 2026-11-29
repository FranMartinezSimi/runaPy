import { renderSafeMarkdown } from "../components/MarkdownView";
import { getImages } from "./cells";
import type { CellModel } from "../types";

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildHtmlReport(docTitle: string, cells: CellModel[]): string {
  const sections = cells
    .map((cell) => {
      if (cell.cell_type === "md") {
        return `<section class="md-content">${renderSafeMarkdown(cell.content)}</section>`;
      }
      const res = cell.result;
      if (!res || !res.ok) return "";
      const parts: string[] = [];
      const imgs = getImages(res);
      for (const b64 of imgs) {
        parts.push(`<img src="data:image/png;base64,${b64}" />`);
      }
      if (res.kind === "html" && res.html_output) {
        parts.push(`<div class="html-embed">${res.html_output}</div>`);
      }
      if (res.kind === "table" && res.columns && res.rows) {
        const ths = res.columns.map((c) => `<th>${escapeHtml(c.name)}</th>`).join("");
        const trs = res.rows
          .slice(0, 100)
          .map(
            (r) =>
              `<tr>${r.map((v) => `<td>${v === null ? "null" : escapeHtml(String(v))}</td>`).join("")}</tr>`
          )
          .join("");
        parts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
      } else if (res.kind === "value" && res.value_repr) {
        parts.push(`<div class="kpi">${escapeHtml(res.value_repr)}</div>`);
      }
      return parts.length ? `<section>${parts.join("\n")}</section>` : "";
    })
    .join("\n");

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>${escapeHtml(docTitle)}</title><style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#0d0f14;color:#e8ecf4;max-width:960px;margin:32px auto;padding:0 20px;line-height:1.6}section{margin-bottom:28px}h1{font-size:22px;margin-bottom:8px}p{color:#94a0b8}table{width:100%;border-collapse:collapse;font-family:ui-monospace,Menlo,monospace;font-size:12px;margin-top:12px}th,td{padding:8px 10px;border-bottom:1px solid #252b37;text-align:left}th{background:#191d26}img{max-width:100%;border-radius:8px;margin-top:12px;border:1px solid #252b37}.kpi{font-family:ui-monospace,Menlo,monospace;font-size:18px;font-weight:700;color:#22c55e;padding:12px;background:#13161d;border-radius:8px;border:1px solid #252b37}</style></head><body>${sections}</body></html>`;
}
