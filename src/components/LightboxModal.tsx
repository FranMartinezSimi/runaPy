import { Download, X } from "lucide-react";

interface LightboxModalProps {
  imageBase64: string | null;
  onClose: () => void;
}

export function LightboxModal({ imageBase64, onClose }: LightboxModalProps) {
  if (!imageBase64) return null;

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-head">
          <span>Vista ampliada del gráfico</span>
          <div className="lightbox-actions">
            <a
              href={`data:image/png;base64,${imageBase64}`}
              download="grafico.png"
              className="pill"
            >
              <Download size={12} /> Descargar PNG
            </a>
            <button className="icon-btn" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>
        <img
          src={`data:image/png;base64,${imageBase64}`}
          alt="Gráfico ampliado"
        />
      </div>
    </div>
  );
}
