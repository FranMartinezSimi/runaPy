import { FilePlus2, FolderInput, FolderOpen } from "lucide-react";
import { useI18n } from "../lib/i18nContext";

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
  const { t } = useI18n();

  return (
    <div className="welcome-screen">
      <div className="welcome-card">
        <div className="welcome-brand">
          <img src="/runa-logo.png" alt="Runa" className="welcome-logo" />
          <div>
            <h1>Runa</h1>
            <span className="welcome-tagline">{t("welcome.tagline")}</span>
          </div>
        </div>
        <p>{t("welcome.subtitle")}</p>
        <div className="welcome-actions">
          <button className="welcome-btn primary" onClick={onOpenFolder}>
            <FolderOpen size={18} />
            <div>
              <strong>{t("welcome.openFolder")}</strong>
              <span>{t("welcome.openFolderSub")}</span>
            </div>
          </button>
          <button className="welcome-btn" onClick={onOpenFileDialog}>
            <FolderInput size={18} />
            <div>
              <strong>{t("welcome.openFile")}</strong>
              <span>{t("welcome.openFileSub")}</span>
            </div>
          </button>
          <button className="welcome-btn" onClick={onCreateBlankDocument}>
            <FilePlus2 size={18} />
            <div>
              <strong>{t("welcome.newDoc")}</strong>
              <span>{t("welcome.newDocSub")}</span>
            </div>
          </button>
        </div>
        <div className="welcome-shortcuts">
          <span>{t("welcome.scOpen")}</span>
          <span>{t("welcome.scSave")}</span>
          <span>{t("welcome.scSidebar")}</span>
          <span>{t("welcome.scRun")}</span>
        </div>
      </div>
    </div>
  );
}
