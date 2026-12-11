import { Download, X } from "lucide-react";
import { useI18n } from "../lib/i18nContext";

interface LightboxModalProps {
  imageBase64: string | null;
  onClose: () => void;
}

export function LightboxModal({ imageBase64, onClose }: LightboxModalProps) {
  const { t } = useI18n();
  if (!imageBase64) return null;

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <div className="lightbox-head">
          <span>{t("lightbox.title")}</span>
          <div className="lightbox-actions">
            <a
              href={`data:image/png;base64,${imageBase64}`}
              download="chart.png"
              className="pill"
            >
              <Download size={12} /> {t("lightbox.download")}
            </a>
            <button className="icon-btn" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>
        <img
          src={`data:image/png;base64,${imageBase64}`}
          alt={t("lightbox.alt")}
        />
      </div>
    </div>
  );
}
