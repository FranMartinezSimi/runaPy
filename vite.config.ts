import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

/**
 * Workaround for @xterm/xterm@6.0.0 + Vite/Rollup minification bug:
 * InputHandler.requestMode declares an unused local TS enum IIFE
 * (`let r;(P=>(...))(r||={});`) that Rollup strips `let r` from while leaving
 * `(void 0||(i={}))`, throwing an uncaught ReferenceError in strict mode the
 * moment zsh/TUIs send DECRQM (`CSI ? Ps $ p`), freezing xterm's write queue.
 */
function fixXterm6EnumMangle(): Plugin {
  const BROKEN_ENUM_RE =
    /let [a-zA-Z_$][\w$]*;\([a-zA-Z_$][\w$]*=>\([^)]*NOT_RECOGNIZED[^)]*\)\)\([a-zA-Z_$][\w$]*\|\|=\{\}\);/g;
  return {
    name: "fix-xterm6-enum-mangle",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("@xterm/xterm")) return null;
      if (!code.includes("NOT_RECOGNIZED")) return null;
      const patched = code.replace(BROKEN_ENUM_RE, "");
      if (patched === code) return null;
      return { code: patched, map: null };
    },
  };
}

export default defineConfig({
  plugins: [fixXterm6EnumMangle(), react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**", "**/worker/.venv/**"],
    },
  },
});
