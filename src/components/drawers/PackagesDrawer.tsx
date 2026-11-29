import { useState } from "react";
import { Search } from "lucide-react";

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
  const [pkgQuery, setPkgQuery] = useState("");
  const [pkgMsg, setPkgMsg] = useState<string | null>(null);

  const handleInstall = async () => {
    const pkg = pkgQuery.trim();
    if (!pkg) return;
    setPkgMsg(null);
    const res = await onInstallPackage(pkg);
    setPkgMsg(res.msg);
    if (res.ok) {
      setPkgQuery("");
    }
  };

  return (
    <div className="drawer-body">
      <div className="drawer-title">LIBRERÍAS (UV · PYPI)</div>
      <div className="pkg-search">
        <Search size={13} />
        <input
          value={pkgQuery}
          onChange={(e) => setPkgQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleInstall()}
          placeholder="ej. plotly, seaborn, scikit-learn..."
        />
      </div>
      <button
        className="pkg-install-btn"
        disabled={!pkgQuery.trim() || !!pkgBusy}
        onClick={handleInstall}
      >
        {pkgBusy ? `Instalando ${pkgBusy}...` : "+ Instalar con uv"}
      </button>
      {pkgMsg && <div className="pkg-msg">{pkgMsg}</div>}
      <div className="drawer-section">
        <div className="section-head">DEPENDENCIAS (PEP 723)</div>
        {dependencies.map((p) => (
          <div key={p} className="drawer-item">
            <div className="item-name">{p}</div>
            <div className="item-sub">uv · activo</div>
          </div>
        ))}
      </div>
    </div>
  );
}
