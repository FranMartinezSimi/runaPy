import { useMemo } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";

marked.setOptions({
  gfm: true,
  breaks: true,
});

function preprocessLatex(md: string): string {
  // Protect fenced code blocks and inline code from LaTeX replacement
  const codeSlots: string[] = [];
  let text = md.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codeSlots.push(match) - 1;
    return `@@CODE_SLOT_${idx}@@`;
  });

  // Display math: $$ ... $$ or \[ ... \]
  text = text.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => {
    const expr = (a ?? b ?? "").trim();
    try {
      return `<div class="katex-block">${katex.renderToString(expr, {
        displayMode: true,
        throwOnError: false,
      })}</div>`;
    } catch {
      return `$$${expr}$$`;
    }
  });

  // Inline math: $ ... $ or \( ... \)
  text = text.replace(
    /(?<!\\)\$([^\n$]+?)(?<!\\)\$|\\\(([^\n]+?)\\\)/g,
    (_, a, b) => {
      const expr = (a ?? b ?? "").trim();
      if (!expr) return _;
      try {
        return katex.renderToString(expr, {
          displayMode: false,
          throwOnError: false,
        });
      } catch {
        return `$${expr}$`;
      }
    }
  );

  // Restore protected code segments
  text = text.replace(/@@CODE_SLOT_(\d+)@@/g, (_, idx) => codeSlots[Number(idx)]);
  return text;
}

export function renderSafeMarkdown(content: string): string {
  const withMath = preprocessLatex(content || "");
  const rawHtml = marked.parse(withMath, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: [
      "align",
      "valign",
      "colspan",
      "rowspan",
      "width",
      "height",
      "style",
      "target",
      "aria-hidden",
      "xmlns",
      "encoding",
    ],
  });
}

interface Props {
  content: string;
  className?: string;
}

export function MarkdownView({ content, className }: Props) {
  const html = useMemo(() => renderSafeMarkdown(content), [content]);
  return (
    <div
      className={`md-content ${className ?? ""}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
