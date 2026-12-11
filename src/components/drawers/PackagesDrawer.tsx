import { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { useI18n } from "../../lib/i18nContext";
import { searchPypiCatalog } from "../../lib/pypiCatalog";

interface PackagesDrawerProps {
  dependencies: string[];
  pkgBusy: string | null;
  onInstallPackage: (pkg: string) => Promise<{ ok: boolean; msg: string }>;
}

export function PackagesDrawer({
  dependencies,
  pkgBusy,
  onInstallPackage,
}: PackagesDrawerProps) {
  const { t } = useI18n();
  const [pkgQuery, setPkgQuery] = useState("");
  const [pkgMsg, setPkgMsg] = useState<string | null>(null);

  const suggestions = useMemo(
    () => searchPypiCatalog(pkgQuery, dependencies, 8),
    [pkgQuery, dependencies]
  );

  const runInstall = async (pkgName: string) => {
    const clean = pkgName.trim();
    if (!clean || pkgBusy) return;
    setPkgMsg(null);
    const res = await onInstallPackage(clean);
    setPkgMsg(res.msg);
    if (res.ok) {
      setPkgQuery("");
    }
  };

  const handleEnter = () => {
    const trimmed = pkgQuery.trim();
    if (!trimmed) return;
    const exactAlias = suggestions.find(
      (s) =>
        s.name.toLowerCase() === trimmed.toLowerCase() ||
        s.aliases.some((a) => a.toLowerCase() === trimmed.toLowerCase())
    );
    void runInstall(exactAlias ? exactAlias.name : trimmed);
  };

  return (
    <div className="drawer-body">
      <div className="drawer-title">{t("pkg.title")}</div>
      <div className="pkg-search">
        <Search size={13} />
        <input
          value={pkgQuery}
          onChange={(e) => setPkgQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleEnter()}
          placeholder={t("pkg.searchPlaceholder")}
        />
      </div>
      {pkgQuery.trim() && (
        <button
          className="pkg-install-btn"
          disabled={!pkgQuery.trim() || !!pkgBusy}
          onClick={handleEnter}
        >
          {pkgBusy
            ? t("pkg.installing", { pkg: pkgBusy })
            : t("pkg.installBtn", { pkg: pkgQuery.trim() })}
        </button>
      )}
      {pkgMsg && <div className="pkg-msg">{pkgMsg}</div>}

      <div className="drawer-section">
        <div className="section-head">
          {pkgQuery.trim() ? t("pkg.suggestions") : t("pkg.popular")}
        </div>
        <div className="pkg-suggest-list">
          {suggestions.length === 0 ? (
            <div className="empty-hint">
              {t("pkg.enterHintBefore")} <code>{pkgQuery.trim()}</code>{" "}
              {t("pkg.enterHintAfter")}
            </div>
          ) : (
            suggestions.map((s) => (
              <button
                key={s.name}
                className={`pkg-suggest-row ${s.installed ? "is-installed" : ""}`}
                disabled={!!pkgBusy || s.installed}
                title={`${s.name} — ${s.description}`}
                onClick={() => runInstall(s.name)}
              >
                <div className="pkg-suggest-main">
                  <span className="pkg-suggest-name">{s.name}</span>
                  <span className="pkg-suggest-desc">{s.description}</span>
                </div>
                <span className="pkg-suggest-action">
                  {s.installed ? (
                    <Check size={12} />
                  ) : pkgBusy === s.name ? (
                    "..."
                  ) : (
                    <Plus size={12} />
                  )}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="drawer-section">
        <div className="section-head">
          {t("pkg.deps", { count: dependencies.length })}
        </div>
        {dependencies.map((p) => (
          <div key={p} className="drawer-item">
            <div className="item-name">{p}</div>
            <div className="item-sub">{t("pkg.activeSub")}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
