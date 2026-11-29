import { FilePlus2, FolderInput, FolderOpen } from "lucide-react";

interface WelcomeScreenProps {
  onOpenFolder: () => void;
  onOpenFileDialog: () => void;
  onCreateBlankDocument: () => void;
}

export function WelcomeScreen({
  onOpenFolder,
  onOpenFileDialog,
  onCreateBlankDocument,
}: WelcomeScreenProps) {
  return (
    <div className="welcome-screen">
      <div className="welcome-card">
        <div className="welcome-brand">
          <img src="/runa-logo.png" alt="Runa" className="welcome-logo" />
          <div>
            <h1>Runa</h1>
            <span className="welcome-tagline">
              Escribe código. Lee respuestas al instante.
            </span>
          </div>
        </div>
        <p>
          Entorno local liviano para Python, SQL (DuckDB) y Markdown con preview de
          informe en vivo.
        </p>
        <div className="welcome-actions">
          <button className="welcome-btn primary" onClick={onOpenFolder}>
            <FolderOpen size={18} />
            <div>
              <strong>Abrir carpeta de proyecto</strong>
              <span>Agrupa tus CSV/Parquet y notebooks con entorno propio</span>
            </div>
          </button>
          <button className="welcome-btn" onClick={onOpenFileDialog}>
            <FolderInput size={18} />
            <div>
              <strong>Abrir archivo (.py / .ipynb)</strong>
              <span>Compatible con notebooks de Jupyter y Google Colab</span>
            </div>
          </button>
          <button className="welcome-btn" onClick={onCreateBlankDocument}>
            <FilePlus2 size={18} />
            <div>
              <strong>Nuevo documento en blanco</strong>
              <span>Empezá desde cero con celdas Markdown, SQL y Python</span>
            </div>
          </button>
        </div>
        <div className="welcome-shortcuts">
          <span>Cmd+O Abrir</span>
          <span>Cmd+S Guardar</span>
          <span>Cmd+B Panel lateral</span>
          <span>Shift+Enter Correr celda</span>
        </div>
      </div>
    </div>
  );
}
