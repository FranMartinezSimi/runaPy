import { X } from "lucide-react";
import type { EnvPromptState, PythonVersionOption } from "../types";

interface EnvSetupModalProps {
  envPrompt: EnvPromptState | null;
  envBusy: boolean;
  envPyVersion: PythonVersionOption;
  onChangeEnvPyVersion: (ver: PythonVersionOption) => void;
  onClose: () => void;
  onUseBaseEnv: () => void;
  onBootstrapExistingVenv: () => void;
  onInitProjectEnv: (pyVer: PythonVersionOption) => void;
}

export function EnvSetupModal({
  envPrompt,
  envBusy,
  envPyVersion,
  onChangeEnvPyVersion,
  onClose,
  onUseBaseEnv,
  onBootstrapExistingVenv,
  onInitProjectEnv,
}: EnvSetupModalProps) {
  if (!envPrompt) return null;

  return (
    <div className="lightbox" onClick={() => !envBusy && onClose()}>
      <div
        className="lightbox-card env-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lightbox-head">
          <strong>
            {envPrompt.mode === "bootstrap"
              ? "Entorno .venv existente detectado"
              : "Configurar entorno Python para esta carpeta"}
          </strong>
          <button className="icon-btn" disabled={envBusy} onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        {envPrompt.mode === "bootstrap" ? (
          <>
            <p className="env-modal-desc">
              La carpeta <code>{envPrompt.dir.split("/").pop()}</code> ya tiene un
              entorno <code>.venv</code> / <code>venv</code> creado, pero le faltan
              las librerías mínimas del motor (<code>duckdb</code>,{" "}
              <code>pandas</code>, <code>matplotlib</code>). Podemos instalarlas ahí
              mismo sin tocar tus demás paquetes, o usar el entorno por defecto.
            </p>
            <div className="env-modal-actions">
              <button className="pill" disabled={envBusy} onClick={onUseBaseEnv}>
                Usar entorno por defecto (Base)
              </button>
              <button
                className="pkg-install-btn"
                disabled={envBusy}
                onClick={onBootstrapExistingVenv}
              >
                {envBusy
                  ? "Preparando .venv existente..."
                  : "Instalar motor en este .venv"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="env-modal-desc">
              La carpeta <code>{envPrompt.dir.split("/").pop()}</code> todavía no
              tiene un entorno <code>.venv</code> propio. Elegí la versión base de
              Python para crearlo con <code>uv</code> (incluye DuckDB, Pandas,
              Polars, PyArrow y Matplotlib), o seguí usando el entorno por defecto.
            </p>
            <div className="setting-group">
              <label>Versión de Python base</label>
              <select
                value={envPyVersion}
                disabled={envBusy}
                onChange={(e) =>
                  onChangeEnvPyVersion(e.target.value as PythonVersionOption)
                }
              >
                <option value="3.11">
                  Python 3.11 (máxima compatibilidad de wheels)
                </option>
                <option value="3.12">
                  Python 3.12 (recomendado para Data Science)
                </option>
                <option value="3.13">Python 3.13</option>
                <option value="3.14">Python 3.14</option>
              </select>
            </div>
            <div className="env-modal-actions">
              <button className="pill" disabled={envBusy} onClick={onUseBaseEnv}>
                Usar entorno por defecto (Base)
              </button>
              <button
                className="pkg-install-btn"
                disabled={envBusy}
                onClick={() => onInitProjectEnv(envPyVersion)}
              >
                {envBusy
                  ? `Creando .venv (Python ${envPyVersion})...`
                  : `Crear .venv (Python ${envPyVersion})`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
