import type {
  AppSettings,
  PythonVersionOption,
  ThemeId,
  WorkerStatus,
} from "../../types";

interface SettingsDrawerProps {
  settings: AppSettings;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  worker: WorkerStatus;
  workspaceDir: string;
  envPyVersion: PythonVersionOption;
  envBusy: boolean;
  onChangeEnvPyVersion: (ver: PythonVersionOption) => void;
  onInitProjectEnv: (pyVer: PythonVersionOption) => void;
  onUseBaseEnv: () => void;
}

export function SettingsDrawer({
  settings,
  onUpdateSettings,
  worker,
  workspaceDir,
  envPyVersion,
  envBusy,
  onChangeEnvPyVersion,
  onInitProjectEnv,
  onUseBaseEnv,
}: SettingsDrawerProps) {
  return (
    <div className="drawer-body">
      <div className="drawer-title">CONFIGURACIÓN</div>

      <div className="section-head">APARIENCIA</div>
      <div className="setting-group">
        <label>Tema visual</label>
        <select
          value={settings.theme}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              theme: e.target.value as ThemeId,
            }))
          }
        >
          <option value="dark">Runa Oscuro (por defecto)</option>
          <option value="midnight">Midnight (alto contraste)</option>
          <option value="dracula">Dracula</option>
          <option value="tokyo-night">Tokyo Night</option>
          <option value="nord">Nord</option>
          <option value="monokai">Monokai</option>
          <option value="gruvbox">Gruvbox Dark</option>
          <option value="catppuccin">Catppuccin Mocha</option>
          <option value="solarized-dark">Solarized Dark</option>
          <option value="light">Claro</option>
        </select>
      </div>

      <div className="setting-group">
        <label>Fuente del editor</label>
        <select
          value={settings.editorFontFamily}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              editorFontFamily: e.target.value as
                | "JetBrains Mono"
                | "SF Mono"
                | "Fira Code",
            }))
          }
        >
          <option value="JetBrains Mono">JetBrains Mono</option>
          <option value="SF Mono">SF Mono / Menlo</option>
          <option value="Fira Code">Fira Code</option>
        </select>
      </div>

      <div className="setting-group">
        <label>Tamaño de fuente</label>
        <select
          value={settings.editorFontSize}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              editorFontSize: Number(e.target.value),
            }))
          }
        >
          <option value={11.5}>Compacto (11.5px)</option>
          <option value={12.5}>Normal (12.5px)</option>
          <option value={14}>Grande (14px)</option>
          <option value={15.5}>Muy grande (15.5px)</option>
        </select>
      </div>

      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.showLineNumbers}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              showLineNumbers: e.target.checked,
            }))
          }
        />
        <span>Mostrar números de línea</span>
      </label>

      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.wordWrap}
          onChange={(e) =>
            onUpdateSettings((s) => ({ ...s, wordWrap: e.target.checked }))
          }
        />
        <span>Ajuste automático de línea</span>
      </label>

      <label
        className="check-row"
        title="Activa reglas estrictas de Ruff (W, Bugbear, Simplify, Upgrade y variables no definidas en la celda)"
      >
        <input
          type="checkbox"
          checked={settings.lintStrict}
          onChange={(e) =>
            onUpdateSettings((s) => ({ ...s, lintStrict: e.target.checked }))
          }
        />
        <span>Sintaxis estricta (Ruff estricto)</span>
      </label>

      <div className="section-head">EJECUCIÓN Y DATOS</div>
      <div className="setting-group">
        <label>Python base para proyectos nuevos</label>
        <select
          value={settings.defaultPythonVersion}
          onChange={(e) => {
            const v = e.target.value as PythonVersionOption;
            onUpdateSettings((s) => ({ ...s, defaultPythonVersion: v }));
            onChangeEnvPyVersion(v);
          }}
        >
          <option value="3.11">Python 3.11 (máx. compatibilidad)</option>
          <option value="3.12">Python 3.12 (recomendado)</option>
          <option value="3.13">Python 3.13</option>
          <option value="3.14">Python 3.14</option>
        </select>
      </div>

      <div className="setting-group">
        <label>Salida por defecto de SQL → var</label>
        <select
          value={settings.sqlOutputFormat}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              sqlOutputFormat: e.target.value as "pandas" | "polars",
            }))
          }
        >
          <option value="pandas">Pandas DataFrame</option>
          <option value="polars">Polars DataFrame (zero-copy)</option>
        </select>
      </div>

      <div className="setting-group">
        <label>Límite en Modo Muestra (Sample)</label>
        <select
          value={settings.sampleLimit}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              sampleLimit: Number(e.target.value),
            }))
          }
        >
          <option value={1000}>1,000 filas</option>
          <option value={5000}>5,000 filas</option>
          <option value={10000}>10,000 filas</option>
          <option value={25000}>25,000 filas</option>
        </select>
      </div>

      <label className="check-row">
        <input
          type="checkbox"
          checked={settings.autoSaveOnRun}
          onChange={(e) =>
            onUpdateSettings((s) => ({
              ...s,
              autoSaveOnRun: e.target.checked,
            }))
          }
        />
        <span>Auto-guardar .py al ejecutar</span>
      </label>

      <div className="drawer-section">
        <div className="section-head">ENTORNO ACTIVO (.venv)</div>
        <div className="drawer-item">
          <div className="item-name">
            {worker.env_label ?? "Base"} · Python {worker.python_version ?? "..."}
          </div>
          <div className="item-sub">
            {workspaceDir
              ? `Carpeta: ${workspaceDir.split("/").pop()}`
              : "Documento en memoria (usa Base)"}
          </div>
        </div>
        <div className="setting-group">
          <label>Versión Python para esta carpeta</label>
          <select
            value={envPyVersion}
            onChange={(e) =>
              onChangeEnvPyVersion(e.target.value as PythonVersionOption)
            }
          >
            <option value="3.11">Python 3.11</option>
            <option value="3.12">Python 3.12</option>
            <option value="3.13">Python 3.13</option>
            <option value="3.14">Python 3.14</option>
          </select>
        </div>
        <button
          className="pkg-install-btn"
          disabled={!workspaceDir || envBusy}
          onClick={() => onInitProjectEnv(envPyVersion)}
        >
          {envBusy
            ? "Creando .venv con uv..."
            : `Crear / usar .venv (Python ${envPyVersion})`}
        </button>
        {worker.env_label && worker.env_label !== "Base" && (
          <button
            className="mini-action-btn"
            disabled={envBusy}
            onClick={onUseBaseEnv}
          >
            Volver al entorno por defecto (Base)
          </button>
        )}
      </div>
    </div>
  );
}
