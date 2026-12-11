import { formatBytes } from "../../lib/cells";
import { useI18n } from "../../lib/i18nContext";
import type { WorkspaceVar } from "../../types";

interface VarsDrawerProps {
  vars: WorkspaceVar[];
  onInspectTabularVar: (varName: string) => void;
}

export function VarsDrawer({ vars, onInspectTabularVar }: VarsDrawerProps) {
  const { t } = useI18n();

  return (
    <div className="drawer-body">
      <div className="drawer-title">{t("vars.title")}</div>
      {vars.length === 0 ? (
        <div className="empty-hint">{t("vars.empty")}</div>
      ) : (
        vars.map((v) => (
          <button
            key={v.name}
            className={`drawer-item ${v.is_tabular ? "clickable" : ""}`}
            onClick={() => {
              if (v.is_tabular) {
                onInspectTabularVar(v.name);
              }
            }}
          >
            <div className="item-name">{v.name}</div>
            <div className="item-sub">
              {v.dtype} · {v.summary} · {formatBytes(v.memory_bytes)}
            </div>
          </button>
        ))
      )}
    </div>
  );
}
