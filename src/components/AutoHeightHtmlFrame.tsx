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
      ? "background:transparent;color:#e8ecf4;color-scheme:dark;"
      : "background:#ffffff;color:#0f172a;";
    const skDark = isSklearn
      ? `
        :root, [id^="sk-container-id-"] {
          --sklearn-color-text: #e8ecf4 !important;
          --sklearn-color-text-muted: #94a3b8 !important;
          --sklearn-color-line: #64748b !important;
          --sklearn-color-border-box: #475569 !important;
          --sklearn-color-background: #13161d !important;
          --sklearn-color-unfitted-level-0: #2b2119 !important;
          --sklearn-color-unfitted-level-1: #3b2a1e !important;
          --sklearn-color-unfitted-level-2: #4d3523 !important;
          --sklearn-color-unfitted-level-3: #63422b !important;
          --sklearn-color-fitted-level-0: #1a2433 !important;
          --sklearn-color-fitted-level-1: #223247 !important;
          --sklearn-color-fitted-level-2: #2b425e !important;
          --sklearn-color-fitted-level-3: #365478 !important;
          --sklearn-color-icon: #94a3b8 !important;
        }
        body { background: #13161d !important; }
        .sk-top-container, .sk-container, .sk-item, .sk-parallel, .sk-parallel-item, .sk-serial {
          background-color: transparent !important;
          color: #e8ecf4 !important;
        }
        .sk-parallel-item::before, .sk-parallel-item::after {
          background-color: #13161d !important;
        }
        .sk-estimator-doc-link { color: #93c5fd !important; }
        div.sk-text-repr-fallback { color: #94a3b8 !important; }
        label.sk-toggleable__label, .sk-label label { color: #f1f5f9 !important; }
        .sk-toggleable__content pre {
          background-color: #0d1017 !important;
          color: #cbd5e1 !important;
          border-color: #334155 !important;
        }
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
