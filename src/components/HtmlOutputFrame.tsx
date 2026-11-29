import { useEffect, useId, useMemo, useState } from "react";

interface Props {
  html: string;
  title?: string;
  fullHeight?: boolean;
}

export function HtmlOutputFrame({ html, title = "Salida HTML", fullHeight = false }: Props) {
  const frameId = useId();
  const [height, setHeight] = useState<number>(fullHeight ? 480 : 140);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (
        e.data &&
        e.data.type === "runa-iframe-height" &&
        e.data.id === frameId &&
        typeof e.data.height === "number"
      ) {
        const clamped = Math.min(640, Math.max(76, Math.ceil(e.data.height) + 16));
        setHeight(clamped);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [frameId]);

  const wrappedDoc = useMemo(() => {
    const isSklearn = html.includes("sk-top-container") || html.includes("sk-estimator");
    const extraCss = `
      html, body {
        margin: 0;
        padding: 8px;
        background: ${isSklearn ? "#13161d" : "#ffffff"};
        color: ${isSklearn ? "#e8ecf4" : "#0f172a"};
        font-family: -apple-system, BlinkMacSystemFont, sans-serif;
        overflow-x: auto;
      }
      ${
        isSklearn
          ? `
        .sk-top-container, .sk-container { background: transparent !important; color: #e8ecf4 !important; }
        .sk-label label, .sk-toggleable__label { background: #191d26 !important; color: #e8ecf4 !important; border-color: #3b82f6 !important; }
        .sk-toggleable__content, .sk-estimator-doc-link { background: #0d0f14 !important; color: #cbd5e1 !important; border-color: #252b37 !important; }
        .sk-table-container, table.parameters { background: #0d0f14 !important; color: #cbd5e1 !important; }
        tr:nth-child(even) { background: #151922 !important; }
      `
          : ""
      }
    `;
    const resizeScript = `
      <script>
        (function() {
          var id = ${JSON.stringify(frameId)};
          function send() {
            var h = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
            parent.postMessage({ type: "runa-iframe-height", id: id, height: h }, "*");
          }
          window.addEventListener("load", send);
          if (typeof ResizeObserver !== "undefined") {
            new ResizeObserver(send).observe(document.body);
          }
          setTimeout(send, 60);
          setTimeout(send, 250);
        })();
      </script>
    `;
    return `<!doctype html><html><head><meta charset="utf-8"/><style>${extraCss}</style></head><body>${html}${resizeScript}</body></html>`;
  }, [html, frameId]);

  return (
    <iframe
      className={`interactive-frame ${fullHeight ? "full" : ""}`}
      style={fullHeight ? undefined : { height: `${height}px` }}
      sandbox="allow-scripts"
      srcDoc={wrappedDoc}
      title={title}
    />
  );
}
