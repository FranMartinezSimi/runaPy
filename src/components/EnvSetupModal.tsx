import { X } from "lucide-react";
import { useI18n } from "../lib/i18nContext";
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
  const { t } = useI18n();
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
              ? t("env.bootstrapTitle")
              : t("env.createTitle")}
          </strong>
          <button className="icon-btn" disabled={envBusy} onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        {envPrompt.mode === "bootstrap" ? (
          <>
            <p className="env-modal-desc">
              {t("env.bootstrapDesc1")}{" "}
              <code>{envPrompt.dir.split("/").pop()}</code>{" "}
              {t("env.bootstrapDesc2")} <code>.venv</code> / <code>venv</code>{" "}
              {t("env.bootstrapDesc3")} (<code>duckdb</code>,{" "}
              <code>pandas</code>, <code>matplotlib</code>)
              {t("env.bootstrapDesc4")}
            </p>
            <div className="env-modal-actions">
              <button className="pill" disabled={envBusy} onClick={onUseBaseEnv}>
                {t("env.useBase")}
              </button>
              <button
                className="pkg-install-btn"
                disabled={envBusy}
                onClick={onBootstrapExistingVenv}
              >
                {envBusy ? t("env.bootstrapping") : t("env.bootstrapBtn")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="env-modal-desc">
              {t("env.bootstrapDesc1")}{" "}
              <code>{envPrompt.dir.split("/").pop()}</code>{" "}
              {t("env.createDesc2")} <code>.venv</code> {t("env.createDesc3")}{" "}
              <code>uv</code> {t("env.createDesc4")}
            </p>
            <div className="setting-group">
              <label>{t("env.basePyLabel")}</label>
              <select
                value={envPyVersion}
                disabled={envBusy}
                onChange={(e) =>
                  onChangeEnvPyVersion(e.target.value as PythonVersionOption)
                }
              >
                <option value="3.11">{t("env.py311")}</option>
                <option value="3.12">{t("env.py312")}</option>
                <option value="3.13">Python 3.13</option>
                <option value="3.14">Python 3.14</option>
              </select>
            </div>
            <div className="env-modal-actions">
              <button className="pill" disabled={envBusy} onClick={onUseBaseEnv}>
                {t("env.useBase")}
              </button>
              <button
                className="pkg-install-btn"
                disabled={envBusy}
                onClick={() => onInitProjectEnv(envPyVersion)}
              >
                {envBusy
                  ? t("env.creating", { ver: envPyVersion })
                  : t("env.createBtn", { ver: envPyVersion })}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
