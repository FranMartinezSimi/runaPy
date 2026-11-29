import { useEffect, useMemo, useState } from "react";

interface Props {
  id: string;
  html: string;
  full?: boolean;
}

export function AutoHeightHtmlFrame({ id, html, full }: Props) {
  const isSklearn = html.includes("sk-top-container") || html.includes("sk-estimator");
  const [height, setHeight] = useState<number>(isSklearn ? 140 : 380);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data && ev.data.type === "runa-iframe-height" && ev.data.id === id) {
        const next = Math.min(540, Math.max(76, Number(ev.data.height) + 18));
        if (!Number.isNaN(next)) setHeight(next);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [id]);

  const srcDoc = useMemo(() => {
    const bgCss = isSklearn
      ? "background:#13161d;color:#e8ecf4;"
      : "background:#ffffff;color:#0f172a;";
    const skDark = isSklearn
      ? `
        .sk-top-container { color: #e8ecf4 !important; }
        .sk-estimator-doc-link { color: #93c5fd !important; }
        div.sk-text-repr-fallback { color: #94a0b8 !important; }
        label.sk-toggleable__label { color: #0f172a !important; }
      `
      : "";
    return `<!doctype html><html><head><meta charset="utf-8"/><style>
      html, body { margin: 0; padding: 10px; ${bgCss} font-family: -apple-system, BlinkMacSystemFont, sans-serif; overflow-x: auto; }
      ${skDark}
    </style></head><body>
      <div id="runa-root">${html}</div>
      <script>
        (function() {
          function report() {
            var el = document.getElementById('runa-root');
            var h = el ? Math.ceil(el.getBoundingClientRect().height + 20) : document.body.scrollHeight;
            window.parent.postMessage({ type: 'runa-iframe-height', id: ${JSON.stringify(id)}, height: h }, '*');
          }
          if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(report).observe(document.body);
          }
          window.addEventListener('load', report);
          setTimeout(report, 60);
        })();
      </script>
    </body></html>`;
  }, [html, id, isSklearn]);

  return (
    <iframe
      className={`interactive-frame ${isSklearn ? "dark-frame" : ""} ${full ? "full" : ""}`}
      style={full ? undefined : { height: `${height}px` }}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      title={`Salida HTML ${id}`}
    />
  );
}
