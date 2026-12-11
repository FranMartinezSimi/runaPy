import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Plug, Unplug } from "lucide-react";
import { useI18n } from "../../lib/i18nContext";
import type { CellType, DbConnection } from "../../types";

interface ConnectionsDrawerProps {
  connections: DbConnection[];
  onRefreshConnections: () => Promise<void>;
  onAddCell: (
    cellType: CellType,
    insertAt?: number,
    initialContent?: string,
    outVar?: string
  ) => void;
  onShowToast: (msg: string) => void;
}

export function ConnectionsDrawer({
  connections,
  onRefreshConnections,
  onAddCell,
  onShowToast,
}: ConnectionsDrawerProps) {
  const { t } = useI18n();
  const [dbAlias, setDbAlias] = useState("my_db");
  const [dbType, setDbType] = useState<
    "sqlite" | "postgres" | "mysql" | "duckdb"
  >("sqlite");
  const [dbConnStr, setDbConnStr] = useState("");
  const [dbReadOnly, setDbReadOnly] = useState(true);
  const [dbBusy, setDbBusy] = useState(false);

  const handleAttachDb = async () => {
    if (!dbAlias.trim() || !dbConnStr.trim()) return;
    setDbBusy(true);
    try {
      await invoke("attach_db", {
        alias: dbAlias.trim(),
        dbType,
        connStr: dbConnStr.trim(),
        readOnly: dbReadOnly,
      });
      await onRefreshConnections();
      onShowToast(
        t("conn.connectedToast", { alias: dbAlias.trim(), type: dbType })
      );
      setDbConnStr("");
    } catch (err) {
      onShowToast(t("conn.errorToast", { err: String(err) }));
    } finally {
      setDbBusy(false);
    }
  };

  const handlePickSqliteFile = async () => {
    try {
      const picked = await openDialog({
        multiple: false,
        filters: [
          { name: "SQLite / DuckDB", extensions: ["sqlite", "db", "duckdb"] },
        ],
      });
      if (typeof picked === "string" && picked) {
        setDbConnStr(picked);
        const fname =
          picked.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "local_db";
        setDbAlias(fname.replace(/[^a-zA-Z0-9_]/g, "_"));
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="drawer-body">
      <div className="drawer-title">{t("conn.title")}</div>
      <div className="conn-form">
        <select
          value={dbType}
          onChange={(e) =>
            setDbType(
              e.target.value as "sqlite" | "postgres" | "mysql" | "duckdb"
            )
          }
        >
          <option value="sqlite">SQLite (.sqlite / .db)</option>
          <option value="postgres">PostgreSQL</option>
          <option value="mysql">MySQL</option>
          <option value="duckdb">DuckDB (.duckdb)</option>
        </select>
        <input
          value={dbAlias}
          onChange={(e) => setDbAlias(e.target.value)}
          placeholder={t("conn.aliasPlaceholder")}
        />
        <div className="conn-input-row">
          <input
            type={
              dbType === "postgres" || dbType === "mysql" ? "password" : "text"
            }
            value={dbConnStr}
            onChange={(e) => setDbConnStr(e.target.value)}
            placeholder={
              dbType === "sqlite" || dbType === "duckdb"
                ? t("conn.filePathPlaceholder")
                : "host=... dbname=... user=... password=..."
            }
          />
          {(dbType === "sqlite" || dbType === "duckdb") && (
            <button className="mini-action-btn" onClick={handlePickSqliteFile}>
              ...
            </button>
          )}
        </div>
        <label className="check-row">
          <input
            type="checkbox"
            checked={dbReadOnly}
            onChange={(e) => setDbReadOnly(e.target.checked)}
          />
          <span>{t("conn.readOnly")}</span>
        </label>
        <button
          className="pkg-install-btn"
          disabled={dbBusy || !dbAlias.trim() || !dbConnStr.trim()}
          onClick={handleAttachDb}
        >
          <Plug size={11} /> {dbBusy ? t("conn.connecting") : t("conn.connect")}
        </button>
      </div>

      <div className="drawer-section">
        <div className="section-head">
          {t("conn.active", { count: connections.length })}
        </div>
        {connections.length === 0 ? (
          <div className="empty-hint">{t("conn.empty")}</div>
        ) : (
          connections.map((c) => (
            <div key={c.alias} className="drawer-item">
              <div className="drawer-head-row">
                <span className="item-name">
                  ● {c.alias} ({c.db_type})
                </span>
                <button
                  className="cell-mini-btn danger"
                  title={t("conn.disconnect")}
                  onClick={async () => {
                    await invoke("detach_db", { alias: c.alias });
                    await onRefreshConnections();
                  }}
                >
                  <Unplug size={11} />
                </button>
              </div>
              {c.tables.slice(0, 6).map((tbl) => (
                <button
                  key={tbl}
                  className="table-chip"
                  onClick={() =>
                    onAddCell(
                      "sql",
                      undefined,
                      `SELECT *\nFROM ${c.alias}.${tbl}\nLIMIT 100`,
                      `df_${tbl}`
                    )
                  }
                >
                  + {tbl}
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
