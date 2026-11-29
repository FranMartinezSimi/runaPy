import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileCode,
  FileDown,
  FilePlus2,
  FileText,
  FolderInput,
  FolderOpen,
  KeyRound,
  ListTree,
  Package,
  PanelLeft,
  PanelLeftClose,
  Pin,
  Play,
  Plug,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  Square,
  Table2,
  TerminalSquare,
  Trash2,
  Unplug,
  X,
} from "lucide-react";
import { CodeCellEditor } from "./components/CodeCellEditor";
import { AutoHeightHtmlFrame } from "./components/AutoHeightHtmlFrame";
import { MarkdownView, renderSafeMarkdown } from "./components/MarkdownView";
import { TerminalPanel } from "./components/TerminalPanel";
import type {
  AppSettings,
  CellModel,
  CellType,
  DbConnection,
  ThemeId,
  DocumentFilePayload,
  ExecutionResult,
  WorkerStatus,
  WorkspaceFile,
  WorkspaceVar,
} from "./types";

type RailTab = "outline" | "files" | "vars" | "connections" | "packages" | "settings";
type RightMode = "document" | "inspector";
type InspectorTab = "table" | "schema" | "chart";
type ViewLayout = "code" | "both" | "result";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  editorFontFamily: "JetBrains Mono",
  editorFontSize: 12.5,
  showLineNumbers: true,
  wordWrap: true,
  defaultPythonVersion: "3.12",
  sqlOutputFormat: "pandas",
  sampleLimit: 5000,
  autoSaveOnRun: false,
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("pyworkbench_settings");
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getImages(res?: ExecutionResult): string[] {
  if (!res) return [];
  if (res.images_png_base64 && res.images_png_base64.length > 0) {
    return res.images_png_base64;
  }
  return res.image_png_base64 ? [res.image_png_base64] : [];
}

const PYPI_ALIASES: Record<string, string> = {
  sklearn: "scikit-learn",
  cv2: "opencv-python",
  PIL: "pillow",
  bs4: "beautifulsoup4",
  yaml: "pyyaml",
  dateutil: "python-dateutil",
  skimage: "scikit-image",
  Bio: "biopython",
};

function extractMissingPackage(res?: ExecutionResult): string | null {
  if (!res || res.ok || res.error_type !== "ModuleNotFoundError") return null;
  const msg = res.error_msg || res.traceback || "";
  const m = msg.match(/No module named ['"]([^'"]+)['"]/);
  if (!m) return null;
  const rootMod = m[1].split(".")[0];
  return PYPI_ALIASES[rootMod] ?? rootMod;
}

function computeCellHash(
  cell: CellModel,
  sampleMode: boolean,
  settings: AppSettings
): string {
  const key = `${cell.cell_type}|${cell.out_var ?? ""}|${sampleMode ? settings.sampleLimit : 0}|${settings.sqlOutputFormat}|${cell.content}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildHtmlReport(docTitle: string, cells: CellModel[]): string {
  const sections = cells
    .map((cell) => {
      if (cell.cell_type === "md") {
        return `<section class="md-content">${renderSafeMarkdown(cell.content)}</section>`;
      }
      const res = cell.result;
      if (!res || !res.ok) return "";
      const parts: string[] = [];
      const imgs = getImages(res);
      for (const b64 of imgs) {
        parts.push(`<img src="data:image/png;base64,${b64}" />`);
      }
      if (res.kind === "html" && res.html_output) {
        parts.push(`<div class="html-embed">${res.html_output}</div>`);
      }
      if (res.kind === "table" && res.columns && res.rows) {
        const ths = res.columns.map((c) => `<th>${escapeHtml(c.name)}</th>`).join("");
        const trs = res.rows
          .slice(0, 100)
          .map(
            (r) =>
              `<tr>${r.map((v) => `<td>${v === null ? "null" : escapeHtml(String(v))}</td>`).join("")}</tr>`
          )
          .join("");
        parts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
      } else if (res.kind === "value" && res.value_repr) {
        parts.push(`<div class="kpi">${escapeHtml(res.value_repr)}</div>`);
      }
      return parts.length ? `<section>${parts.join("\n")}</section>` : "";
    })
    .join("\n");

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>${escapeHtml(docTitle)}</title><style>body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;background:#0d0f14;color:#e8ecf4;max-width:960px;margin:32px auto;padding:0 20px;line-height:1.6}section{margin-bottom:28px}h1{font-size:22px;margin-bottom:8px}p{color:#94a0b8}table{width:100%;border-collapse:collapse;font-family:ui-monospace,Menlo,monospace;font-size:12px;margin-top:12px}th,td{padding:8px 10px;border-bottom:1px solid #252b37;text-align:left}th{background:#191d26}img{max-width:100%;border-radius:8px;margin-top:12px;border:1px solid #252b37}.kpi{font-family:ui-monospace,Menlo,monospace;font-size:18px;font-weight:700;color:#22c55e;padding:12px;background:#13161d;border-radius:8px;border:1px solid #252b37}</style></head><body>${sections}</body></html>`;
}

interface OutlineEntry {
  cell: CellModel;
  index: number;
  label: string;
  isHeading: boolean;
  isProse: boolean;
  indentLevel: number;
  badge: "PY" | "SQL" | null;
}

function buildOutlineItems(cells: CellModel[]): OutlineEntry[] {
  let currentSectionDepth = 0;
  return cells.map((cell, index) => {
    const lines = cell.content
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const first = lines[0] ?? "";

    if (cell.cell_type === "md") {
      const headingMatch = first.match(/^(#{1,3})\s+(.+)/);
      if (headingMatch) {
        const level = headingMatch[1].length; // 1, 2, 3
        currentSectionDepth = level;
        const cleanTitle = headingMatch[2]
          .replace(/[*_`~#]/g, "")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .trim();
        return {
          cell,
          index,
          label: cleanTitle || "(Título vacío)",
          isHeading: true,
          isProse: false,
          indentLevel: level - 1,
          badge: null,
        };
      }
      const cleanProse = first
        .replace(/[*_`~>]/g, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return {
        cell,
        index,
        label: cleanProse || "(Markdown vacío)",
        isHeading: false,
        isProse: true,
        indentLevel: Math.min(currentSectionDepth, 2),
        badge: null,
      };
    }

    if (cell.cell_type === "sql") {
      let label = cell.out_var?.trim() || "";
      if (!label) {
        const commentLine = lines.find((l) => l.startsWith("--"));
        label = commentLine
          ? commentLine.replace(/^--+\s*/, "").trim()
          : first || "(SQL vacío)";
      }
      return {
        cell,
        index,
        label,
        isHeading: false,
        isProse: false,
        indentLevel: Math.min(currentSectionDepth, 2),
        badge: "SQL",
      };
    }

    // Python: prioriza # comentario descriptivo, def/class, o primera línea útil
    let label = "";
    const meaningfulComment = lines.find(
      (l) => l.startsWith("#") && !/^#\s*[=\-*_]{3,}\s*$/.test(l)
    );
    if (meaningfulComment && lines[0] === meaningfulComment) {
      label = meaningfulComment.replace(/^#+\s*/, "").trim();
    } else {
      const defMatch = lines
        .map((l) => l.match(/^(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)/))
        .find(Boolean);
      if (defMatch) {
        label =
          defMatch[1] === "def"
            ? `def ${defMatch[2]}()`
            : `class ${defMatch[2]}`;
      } else {
        label = first || "(Python vacío)";
      }
    }

    return {
      cell,
      index,
      label,
      isHeading: false,
      isProse: false,
      indentLevel: Math.min(currentSectionDepth, 2),
      badge: "PY",
    };
  });
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [cells, setCells] = useState<CellModel[]>([]);
  const [dependencies, setDependencies] = useState<string[]>([
    "duckdb",
    "pandas",
    "polars",
    "pyarrow",
    "matplotlib",
  ]);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [dirty, setDirty] = useState<boolean>(false);
  const [workspaceDir, setWorkspaceDir] = useState<string>("");
  const [toast, setToast] = useState<string | null>(null);

  const [activeId, setActiveId] = useState<string>("");
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [railTab, setRailTab] = useState<RailTab>("files");
  const [drawerOpen, setDrawerOpen] = useState<boolean>(true);
  const [collapsedFileGroups, setCollapsedFileGroups] = useState<Record<string, boolean>>({});
  const [outlineOnlyHeadings, setOutlineOnlyHeadings] = useState<boolean>(false);
  const [terminalOpen, setTerminalOpen] = useState<boolean>(false);
  const [terminalHeight, setTerminalHeight] = useState<number>(250);
  const [drawerWidth, setDrawerWidth] = useState<number>(235);
  const [splitPct, setSplitPct] = useState<number>(50);
  const [viewLayout, setViewLayout] = useState<ViewLayout>("both");
  const [rightMode, setRightMode] = useState<RightMode>("document");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("table");
  const [sampleMode, setSampleMode] = useState<boolean>(true);
  const [worker, setWorker] = useState<WorkerStatus>({
    running: false,
    pid: null,
    python_version: null,
    rss_mb: 0,
    cpu_pct: 0,
    socket_path: "",
    env_label: "Base",
  });
  const [metricsHistory, setMetricsHistory] = useState<{ rss: number; cpu: number }[]>([]);
  const [peakRssMb, setPeakRssMb] = useState<number>(0);
  const [runElapsedSec, setRunElapsedSec] = useState<number>(0);
  const [showMonitor, setShowMonitor] = useState<boolean>(false);
  const [showPyPicker, setShowPyPicker] = useState<boolean>(false);
  const [switchingPy, setSwitchingPy] = useState<string | null>(null);
  const [vars, setVars] = useState<WorkspaceVar[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [connections, setConnections] = useState<DbConnection[]>([]);
  const [dbAlias, setDbAlias] = useState("mi_db");
  const [dbType, setDbType] = useState<"sqlite" | "postgres" | "mysql" | "duckdb">("sqlite");
  const [dbConnStr, setDbConnStr] = useState("");
  const [dbReadOnly, setDbReadOnly] = useState(true);
  const [dbBusy, setDbBusy] = useState(false);

  const [pkgQuery, setPkgQuery] = useState("");
  const [pkgBusy, setPkgBusy] = useState<string | null>(null);
  const [pkgMsg, setPkgMsg] = useState<string | null>(null);
  const [envBusy, setEnvBusy] = useState(false);
  const [envPrompt, setEnvPrompt] = useState<{
    dir: string;
    mode: "create" | "bootstrap";
  } | null>(null);
  const [envPyVersion, setEnvPyVersion] = useState<"3.11" | "3.12" | "3.13" | "3.14">(
    () => loadSettings().defaultPythonVersion
  );
  const [isRunningAny, setIsRunningAny] = useState(false);

  const [inspectedVarOverride, setInspectedVarOverride] = useState<ExecutionResult | null>(null);
  const [previewRowLimit, setPreviewRowLimit] = useState<10 | 20 | 30>(10);
  const [tablePage, setTablePage] = useState<{
    offset: number;
    limit: 10 | 20 | 30;
    sortBy: string | null;
    sortDir: "asc" | "desc";
  }>({ offset: 0, limit: 10, sortBy: null, sortDir: "asc" });
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    try {
      localStorage.setItem("pyworkbench_settings", JSON.stringify(settings));
    } catch {
      // ignore
    }
    document.documentElement.setAttribute("data-theme", settings.theme);
    document.documentElement.style.setProperty(
      "--editor-font-size",
      `${settings.editorFontSize}px`
    );
    const fontStack =
      settings.editorFontFamily === "SF Mono"
        ? "'SF Mono', Menlo, ui-monospace, monospace"
        : settings.editorFontFamily === "Fira Code"
          ? "'Fira Code', 'JetBrains Mono', ui-monospace, monospace"
          : "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
    document.documentElement.style.setProperty("--editor-font-family", fontStack);
  }, [settings]);

  useEffect(() => {
    invoke<WorkerStatus>("start_worker")
      .then((s) => setWorker(s))
      .catch((err) => console.error("Worker init error:", err));
  }, []);

  useEffect(() => {
    const pollMs = isRunningAny ? 1000 : 3500;
    const timer = setInterval(() => {
      invoke<WorkerStatus>("get_worker_status")
        .then((s) => {
          setWorker(s);
          const cpu = s.cpu_pct ?? 0;
          setPeakRssMb((prev) => Math.max(prev, s.rss_mb));
          setMetricsHistory((prev) => [...prev.slice(-39), { rss: s.rss_mb, cpu }]);
        })
        .catch(() => {});
    }, pollMs);
    return () => clearInterval(timer);
  }, [isRunningAny]);

  useEffect(() => {
    if (!isRunningAny) {
      setRunElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const t = setInterval(() => {
      setRunElapsedSec((Date.now() - t0) / 1000);
    }, 200);
    return () => clearInterval(t);
  }, [isRunningAny]);

  // Synchronized scroll from active cell to Vista Documento block
  useEffect(() => {
    if (rightMode !== "document" || !activeId) return;
    const el = document.getElementById(`preview-${activeId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeId, rightMode]);

  const refreshFiles = async () => {
    try {
      const f = await invoke<WorkspaceFile[]>("list_workspace_files");
      setFiles(f);
    } catch {
      // ignore
    }
  };

  const refreshVars = async () => {
    try {
      const resp = await invoke<{ vars: WorkspaceVar[] }>("list_vars");
      setVars(resp.vars ?? []);
    } catch {
      // ignore
    }
  };

  const refreshConnections = async () => {
    try {
      const resp = await invoke<{ connections: DbConnection[] }>("list_connections");
      setConnections(resp.connections ?? []);
    } catch {
      // ignore
    }
  };

  const createBlankDocument = async () => {
    await invoke("reset_worker_memory").catch(() => {});
    setVars([]);
    setConnections([]);
    setPeakRssMb(0);
    const blank: CellModel[] = [
      {
        id: "c1",
        cell_type: "md",
        content: "# Nuevo análisis\nDescripción del objetivo.",
        status: "fresh",
        editingMd: false,
      },
      {
        id: "c2",
        cell_type: "py",
        content: "",
        status: "idle",
      },
    ];
    setCells(blank);
    setActiveId("c2");
    setDocPath(null);
    setPinnedId(null);
    setInspectedVarOverride(null);
    setDirty(true);
  };

  const handleOpenFolder = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false });
      if (typeof selected === "string" && selected) {
        const list = await invoke<WorkspaceFile[]>("set_workspace_dir", {
          dir: selected,
        });
        setWorkspaceDir(selected);
        setFiles(list);
        setVars([]);
        setConnections([]);
        setInspectedVarOverride(null);
        setPinnedId(null);
        setPeakRssMb(0);
        // Close document from previous folder so projects never mix
        if (docPath && !docPath.startsWith(selected)) {
          setCells([]);
          setDocPath(null);
          setDirty(false);
        } else {
          setCells((prev) =>
            prev.map((c) =>
              c.cell_type === "md"
                ? c
                : { ...c, status: "stale", result: undefined, lastRunHash: undefined }
            )
          );
        }
        setRailTab("files");
        setDrawerOpen(true);
        const st = await invoke<WorkerStatus>("get_worker_status");
        setWorker(st);

        // Check if this folder has an existing .venv/venv and whether it has worker deps
        const envInfo = await invoke<{ has_venv: boolean; venv_ready: boolean }>(
          "check_project_env",
          { dir: selected }
        );
        if (!envInfo.has_venv) {
          setEnvPyVersion(settings.defaultPythonVersion);
          setEnvPrompt({ dir: selected, mode: "create" });
        } else if (!envInfo.venv_ready) {
          setEnvPrompt({ dir: selected, mode: "bootstrap" });
        } else {
          showToast(`Proyecto abierto: ${selected.split("/").pop()} (.venv detectado y activo)`);
        }
      }
    } catch (err) {
      showToast(`Error abriendo carpeta: ${String(err)}`);
    }
  };

  const openDocumentFromPath = async (path: string) => {
    try {
      // Wipe previous document's Python RAM & DuckDB tables before loading the new file
      await invoke("reset_worker_memory").catch(() => {});
      setVars([]);
      setConnections([]);
      setPeakRssMb(0);

      const doc = await invoke<DocumentFilePayload>("load_document", { path });
      const loadedCells: CellModel[] =
        doc.cells.length > 0
          ? doc.cells.map((c) => ({
              id: c.id,
              cell_type: c.cell_type,
              out_var: c.out_var ?? undefined,
              content: c.content,
              status: c.cell_type === "md" ? "fresh" : "stale",
              editingMd: false,
            }))
          : [
              {
                id: "c1",
                cell_type: "py",
                content: "",
                status: "stale",
              },
            ];
      setCells(loadedCells);
      if (doc.dependencies.length > 0) setDependencies(doc.dependencies);
      setActiveId(loadedCells[0].id);
      setPinnedId(null);
      setInspectedVarOverride(null);

      const parent = path.substring(0, path.lastIndexOf("/"));
      if (parent) {
        const list = await invoke<WorkspaceFile[]>("set_workspace_dir", {
          dir: parent,
        });
        setWorkspaceDir(parent);
        setFiles(list);
      }

      if (path.toLowerCase().endsWith(".ipynb")) {
        setDocPath(path.replace(/\.ipynb$/i, ".py"));
        setDirty(true);
        showToast("Notebook .ipynb importado — guardalo como .py con Cmd+S");
      } else {
        setDocPath(path);
        setDirty(false);
        showToast(`Abierto: ${path.split("/").pop()}`);
      }
    } catch (err) {
      showToast(`Error abriendo archivo: ${String(err)}`);
    }
  };

  const handleOpenFileDialog = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: "Notebooks", extensions: ["py", "ipynb"] }],
      });
      if (typeof selected === "string" && selected) {
        await openDocumentFromPath(selected);
      }
    } catch (err) {
      showToast(`Error: ${String(err)}`);
    }
  };

  const buildDocPayload = (): DocumentFilePayload => ({
    dependencies,
    cells: cells.map((c) => ({
      id: c.id,
      cell_type: c.cell_type,
      out_var: c.out_var ?? null,
      content: c.content,
    })),
  });

  const handleSave = async (forceSaveAs = false) => {
    if (cells.length === 0) return;
    try {
      let targetPath = forceSaveAs ? null : docPath;
      if (!targetPath) {
        const chosen = await saveDialog({
          defaultPath: workspaceDir ? `${workspaceDir}/analisis.py` : "analisis.py",
          filters: [{ name: "Python Notebook (.py)", extensions: ["py"] }],
        });
        if (!chosen) return;
        targetPath = chosen;
      }
      await invoke("save_document", { path: targetPath, doc: buildDocPayload() });
      setDocPath(targetPath);
      setDirty(false);
      await refreshFiles();
      showToast(`Guardado: ${targetPath.split("/").pop()}`);
    } catch (err) {
      showToast(`Error guardando: ${String(err)}`);
    }
  };

  const handleExportIpynb = async () => {
    if (cells.length === 0) return;
    try {
      const baseName = docPath
        ? docPath.split("/").pop()?.replace(/\.py$/i, ".ipynb") ?? "notebook.ipynb"
        : "notebook.ipynb";
      const chosen = await saveDialog({
        defaultPath: workspaceDir ? `${workspaceDir}/${baseName}` : baseName,
        filters: [{ name: "Jupyter Notebook (.ipynb)", extensions: ["ipynb"] }],
      });
      if (!chosen) return;
      await invoke("save_document", { path: chosen, doc: buildDocPayload() });
      await refreshFiles();
      showToast(`Exportado .ipynb: ${chosen.split("/").pop()}`);
    } catch (err) {
      showToast(`Error exportando .ipynb: ${String(err)}`);
    }
  };

  const handleExportHtml = async () => {
    if (cells.length === 0) return;
    try {
      const title = docPath?.split("/").pop() ?? "informe.py";
      const chosen = await saveDialog({
        defaultPath: workspaceDir ? `${workspaceDir}/informe.html` : "informe.html",
        filters: [{ name: "Informe HTML", extensions: ["html"] }],
      });
      if (!chosen) return;
      const html = buildHtmlReport(title, cells);
      await invoke("save_text_file", { path: chosen, content: html });
      await refreshFiles();
      showToast(`Informe HTML exportado: ${chosen.split("/").pop()}`);
    } catch (err) {
      showToast(`Error exportando HTML: ${String(err)}`);
    }
  };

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
      await refreshConnections();
      showToast(`Conectado a ${dbAlias} (${dbType})`);
      setDbConnStr("");
    } catch (err) {
      showToast(`Error conectando DB: ${String(err)}`);
    } finally {
      setDbBusy(false);
    }
  };

  const handlePickSqliteFile = async () => {
    try {
      const picked = await openDialog({
        multiple: false,
        filters: [{ name: "SQLite / DuckDB", extensions: ["sqlite", "db", "duckdb"] }],
      });
      if (typeof picked === "string" && picked) {
        setDbConnStr(picked);
        const fname = picked.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "local_db";
        setDbAlias(fname.replace(/[^a-zA-Z0-9_]/g, "_"));
      }
    } catch {
      // ignore
    }
  };

  const handleInitProjectEnv = async (pyVer?: string) => {
    if (!workspaceDir) {
      showToast("Abrí primero una carpeta de proyecto");
      return;
    }
    const chosenVer = pyVer ?? envPyVersion;
    setEnvBusy(true);
    showToast(`Creando .venv (Python ${chosenVer}) con uv...`);
    try {
      const st = await invoke<WorkerStatus>("init_project_env", {
        pythonVersion: chosenVer,
      });
      setWorker(st);
      setEnvPrompt(null);
      await refreshFiles();
      showToast(
        `Entorno Python ${chosenVer} listo en ${workspaceDir.split("/").pop()}/.venv`
      );
    } catch (err) {
      showToast(`Error creando entorno: ${String(err)}`);
    } finally {
      setEnvBusy(false);
    }
  };

  const handleBootstrapExistingVenv = async () => {
    setEnvBusy(true);
    showToast("Instalando librerías base del motor en tu .venv existente...");
    try {
      const st = await invoke<WorkerStatus>("bootstrap_existing_venv");
      setWorker(st);
      setEnvPrompt(null);
      showToast("Tu entorno existente quedó listo y activo");
    } catch (err) {
      showToast(`Error preparando .venv existente: ${String(err)}`);
    } finally {
      setEnvBusy(false);
    }
  };

  const handleUseBaseEnv = async () => {
    setEnvBusy(true);
    try {
      const st = await invoke<WorkerStatus>("use_base_env");
      setWorker(st);
      setEnvPrompt(null);
      showToast("Usando entorno por defecto (Base)");
    } catch (err) {
      showToast(`Error cambiando a entorno Base: ${String(err)}`);
    } finally {
      setEnvBusy(false);
    }
  };

  const handleSwitchPythonVersion = async (pyVer: string) => {
    setShowPyPicker(false);
    setSwitchingPy(pyVer);
    showToast(`Cambiando entorno activo a Python ${pyVer} con uv...`);
    try {
      const st = await invoke<WorkerStatus>("switch_python_version", {
        pythonVersion: pyVer,
      });
      setWorker(st);
      setVars([]);
      setConnections([]);
      setPeakRssMb(0);
      setCells((prev) =>
        prev.map((c) =>
          c.cell_type === "md"
            ? c
            : { ...c, status: "stale", lastRunHash: undefined }
        )
      );
      showToast(`Entorno actualizado a Python ${st.python_version ?? pyVer}`);
    } catch (err) {
      showToast(`Error cambiando a Python ${pyVer}: ${String(err)}`);
    } finally {
      setSwitchingPy(null);
    }
  };

  const menuHandlersRef = useRef<{
    new: () => void;
    open_folder: () => void;
    open_file: () => void;
    save: () => void;
    save_as: () => void;
    export_ipynb: () => void;
    export_html: () => void;
    toggle_sidebar: () => void;
    toggle_terminal: () => void;
    view_code: () => void;
    view_both: () => void;
    view_result: () => void;
  } | null>(null);

  menuHandlersRef.current = {
    new: () => createBlankDocument(),
    open_folder: () => handleOpenFolder(),
    open_file: () => handleOpenFileDialog(),
    save: () => handleSave(false),
    save_as: () => handleSave(true),
    export_ipynb: () => handleExportIpynb(),
    export_html: () => handleExportHtml(),
    toggle_sidebar: () => setDrawerOpen((o) => !o),
    toggle_terminal: () => setTerminalOpen((o) => !o),
    view_code: () => setViewLayout("code"),
    view_both: () => setViewLayout("both"),
    view_result: () => setViewLayout("result"),
  };

  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const delta = startY - ev.clientY;
      const maxH = Math.max(220, Math.floor(window.innerHeight * 0.72));
      setTerminalHeight(Math.max(120, Math.min(maxH, startH + delta)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<string>("menu-action", (event) => {
      const action = event.payload as keyof NonNullable<typeof menuHandlersRef.current>;
      menuHandlersRef.current?.[action]?.();
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave(e.shiftKey);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleOpenFileDialog();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setDrawerOpen((o) => !o);
      } else if (e.ctrlKey && e.key === "`") {
        e.preventDefault();
        setTerminalOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const startDrawerResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = drawerWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(400, Math.max(170, startW + (ev.clientX - startX)));
      setDrawerWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startSplitResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = (e.currentTarget as HTMLElement).parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.min(76, Math.max(24, pct)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const toggleRailTab = (tab: RailTab) => {
    if (railTab === tab && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setRailTab(tab);
      setDrawerOpen(true);
    }
  };

  const executeSingleCell = async (
    target: CellModel,
    useSample: boolean
  ): Promise<boolean> => {
    const runHash = computeCellHash(target, useSample, settings);
    setCells((prev) =>
      prev.map((c) => (c.id === target.id ? { ...c, status: "running" } : c))
    );

    try {
      let res: ExecutionResult;
      if (target.cell_type === "sql") {
        res = await invoke<ExecutionResult>("run_sql", {
          sql: target.content,
          outVar: target.out_var || "sql_result",
          sampleLimit: useSample ? settings.sampleLimit : null,
          outputFormat: settings.sqlOutputFormat,
        });
      } else {
        res = await invoke<ExecutionResult>("run_python", {
          code: target.content,
        });
      }

      setCells((prev) =>
        prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                status: res.ok ? "fresh" : "error",
                result: res,
                lastRunHash: res.ok ? runHash : undefined,
                consoleExpanded: !res.ok ? true : c.consoleExpanded,
              }
            : c
        )
      );
      setInspectedVarOverride(null);
      setTablePage({ offset: 0, limit: 10, sortBy: null, sortDir: "asc" });
      return res.ok;
    } catch (err) {
      const msg = String(err);
      setCells((prev) =>
        prev.map((c) =>
          c.id === target.id
            ? {
                ...c,
                status: "error",
                consoleExpanded: true,
                result: {
                  ok: false,
                  kind: "empty",
                  duration_ms: 0,
                  stdout: "",
                  stderr: msg,
                  error_type: "WorkerError",
                  error_msg: msg,
                  traceback: msg,
                },
              }
            : c
        )
      );
      return false;
    }
  };

  const runCell = async (
    cellId: string,
    sampleOverride?: boolean,
    advanceAfter = false,
    forceUpstream = false
  ) => {
    const idx = cells.findIndex((c) => c.id === cellId);
    if (idx === -1) return;
    const target = cells[idx];
    if (target.cell_type === "md") return;

    const useSample = sampleOverride ?? sampleMode;
    setIsRunningAny(true);
    try {
      let upstreamChanged = false;
      for (let i = 0; i < idx; i++) {
        const up = cells[i];
        if (up.cell_type === "md") continue;
        const hash = computeCellHash(up, useSample, settings);
        const needsRun =
          forceUpstream ||
          upstreamChanged ||
          up.status !== "fresh" ||
          up.lastRunHash !== hash;
        if (needsRun) {
          const ok = await executeSingleCell(up, useSample);
          if (!ok) return;
          upstreamChanged = true;
        }
      }
      await executeSingleCell(target, useSample);
      await refreshVars();
      if (settings.autoSaveOnRun && docPath) {
        await invoke("save_document", { path: docPath, doc: buildDocPayload() }).catch(
          () => {}
        );
        setDirty(false);
      }
      if (advanceAfter && idx + 1 < cells.length) {
        setActiveId(cells[idx + 1].id);
      }
    } finally {
      setIsRunningAny(false);
    }
  };

  const runStaleCells = async () => {
    setIsRunningAny(true);
    try {
      let upstreamChanged = false;
      for (const cell of cells) {
        if (cell.cell_type === "md") continue;
        const hash = computeCellHash(cell, sampleMode, settings);
        if (upstreamChanged || cell.status !== "fresh" || cell.lastRunHash !== hash) {
          const ok = await executeSingleCell(cell, sampleMode);
          if (!ok) break;
          upstreamChanged = true;
        }
      }
      await refreshVars();
    } finally {
      setIsRunningAny(false);
    }
  };

  const addCell = (
    cellType: CellType,
    insertAt?: number,
    initialContent?: string,
    outVar?: string
  ) => {
    const id = `c${Date.now().toString(36).slice(-5)}`;
    const newCell: CellModel = {
      id,
      cell_type: cellType,
      out_var:
        cellType === "sql" ? (outVar ?? `tabla_${cells.length + 1}`) : undefined,
      content:
        initialContent ??
        (cellType === "md"
          ? "## Nueva sección\nNotas del análisis."
          : cellType === "sql"
            ? "SELECT 1"
            : ""),
      status: cellType === "md" ? "fresh" : "stale",
      editingMd: cellType === "md",
    };
    setCells((prev) => {
      if (insertAt === undefined) return [...prev, newCell];
      const next = [...prev];
      next.splice(insertAt, 0, newCell);
      return next;
    });
    setActiveId(id);
    setDirty(true);
  };

  const deleteCell = (cellId: string) => {
    setCells((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((c) => c.id !== cellId);
      if (activeId === cellId) setActiveId(next[0].id);
      if (pinnedId === cellId) setPinnedId(null);
      return next;
    });
    setDirty(true);
  };

  const moveCell = (cellId: string, dir: -1 | 1) => {
    setCells((prev) => {
      const idx = prev.findIndex((c) => c.id === cellId);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next.map((c, i) =>
        i >= Math.min(idx, target) && c.cell_type !== "md" && c.status === "fresh"
          ? { ...c, status: "stale" }
          : c
      );
    });
    setDirty(true);
  };

  const duplicateCell = (cellId: string) => {
    const idx = cells.findIndex((c) => c.id === cellId);
    if (idx === -1) return;
    const orig = cells[idx];
    addCell(
      orig.cell_type,
      idx + 1,
      orig.content,
      orig.out_var ? `${orig.out_var}_2` : undefined
    );
  };

  const cycleCellType = (cellId: string) => {
    const order: CellType[] = ["py", "sql", "md"];
    setCells((prev) =>
      prev.map((c) => {
        if (c.id !== cellId) return c;
        const nextType = order[(order.indexOf(c.cell_type) + 1) % order.length];
        return {
          ...c,
          cell_type: nextType,
          out_var: nextType === "sql" ? c.out_var || "sql_result" : undefined,
          status: nextType === "md" ? "fresh" : "stale",
          editingMd: nextType === "md",
        };
      })
    );
    setDirty(true);
  };

  const updateCellContent = (cellId: string, content: string) => {
    setDirty(true);
    setCells((prev) => {
      const idx = prev.findIndex((c) => c.id === cellId);
      return prev.map((c, i) => {
        if (c.id === cellId) {
          const updated = { ...c, content };
          const hash = computeCellHash(updated, sampleMode, settings);
          const sameAsCached = c.lastRunHash && c.lastRunHash === hash;
          return {
            ...updated,
            status:
              c.cell_type === "md"
                ? "fresh"
                : sameAsCached
                  ? "fresh"
                  : "stale",
          };
        }
        if (i > idx && c.cell_type !== "md" && c.status === "fresh") {
          return { ...c, status: "stale" };
        }
        return c;
      });
    });
  };

  const handleInstallPkg = async () => {
    const pkg = pkgQuery.trim();
    if (!pkg) return;
    setPkgBusy(pkg);
    setPkgMsg(null);
    try {
      const msg = await invoke<string>("install_package", { package: pkg });
      setPkgMsg(msg);
      if (!dependencies.includes(pkg)) {
        setDependencies((prev) => [...prev, pkg]);
        setDirty(true);
      }
      setPkgQuery("");
    } catch (e) {
      setPkgMsg(String(e));
    } finally {
      setPkgBusy(null);
    }
  };

  const handleQuickInstall = async (cellId: string, pkgName: string) => {
    setPkgBusy(pkgName);
    showToast(`Instalando '${pkgName}' con uv...`);
    try {
      await invoke<string>("install_package", { package: pkgName });
      if (!dependencies.includes(pkgName)) {
        setDependencies((prev) => [...prev, pkgName]);
        setDirty(true);
      }
      setCells((prev) =>
        prev.map((c) =>
          c.cell_type === "md" ? c : { ...c, status: "stale", lastRunHash: undefined }
        )
      );
      showToast(`'${pkgName}' instalado — re-ejecutando celda...`);
      await runCell(cellId, undefined, false, true);
    } catch (e) {
      showToast(`Error instalando ${pkgName}: ${String(e)}`);
    } finally {
      setPkgBusy(null);
    }
  };

  const loadTablePage = async (
    varName: string,
    offset: number,
    sortBy: string | null,
    sortDir: "asc" | "desc",
    limitOverride?: 10 | 20 | 30
  ) => {
    const pageLimit = limitOverride ?? tablePage.limit;
    try {
      const res = await invoke<ExecutionResult>("fetch_rows", {
        varName,
        offset,
        limit: pageLimit,
        sortBy,
        sortDir,
      });
      setInspectedVarOverride({
        ...res,
        ok: true,
        kind: "table",
        duration_ms: 0,
        stdout: "",
        stderr: "",
      });
      setTablePage({ offset, limit: pageLimit, sortBy, sortDir });
      setRightMode("inspector");
      setInspectorTab("table");
    } catch (err) {
      showToast(`Error paginando ${varName}: ${String(err)}`);
    }
  };

  const handleSortColumn = (varName: string, colName: string) => {
    const nextDir: "asc" | "desc" =
      tablePage.sortBy === colName && tablePage.sortDir === "asc" ? "desc" : "asc";
    loadTablePage(varName, 0, colName, nextDir);
  };

  const staleCount = useMemo(
    () => cells.filter((c) => c.cell_type !== "md" && c.status === "stale").length,
    [cells]
  );

  const sqlSchema = useMemo(() => {
    const schema: Record<string, string[]> = {};
    for (const v of vars) {
      if (v.is_tabular && v.columns && v.columns.length > 0) {
        schema[v.name] = v.columns;
      }
    }
    return schema;
  }, [vars]);

  const inspectedCell = useMemo(() => {
    const id = pinnedId ?? activeId;
    return cells.find((c) => c.id === id) ?? cells[0];
  }, [cells, pinnedId, activeId]);

  const inspectedIndex = useMemo(
    () => cells.findIndex((c) => c.id === inspectedCell?.id) + 1,
    [cells, inspectedCell]
  );
  const activeIndex = useMemo(
    () => cells.findIndex((c) => c.id === activeId) + 1,
    [cells, activeId]
  );

  const activeInspectorRes = inspectedVarOverride ?? inspectedCell?.result;
  const tableOut =
    activeInspectorRes?.kind === "table" ? activeInspectorRes : null;
  const inspectorImages = getImages(activeInspectorRes);

  const docDisplayName =
    cells.length === 0
      ? "Runa"
      : docPath
        ? docPath.split("/").pop()
        : "sin_titulo.py";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            className="icon-btn"
            title={drawerOpen ? "Ocultar panel lateral (Cmd+B)" : "Mostrar panel lateral (Cmd+B)"}
            onClick={() => setDrawerOpen((o) => !o)}
          >
            {drawerOpen ? <PanelLeftClose size={14} /> : <PanelLeft size={14} />}
          </button>
          <img src="/runa-logo.png" alt="Runa" className="topbar-logo" />
          <span className="doc-name">
            {dirty && cells.length > 0 ? "• " : ""}
            {docDisplayName}
          </span>
          {cells.length > 0 && (
            <div className="layout-switch" title="Cambiar distribución de paneles">
              {(
                [
                  ["code", "Código"],
                  ["both", "Ambos"],
                  ["result", "Resultado"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  className={`layout-btn ${viewLayout === k ? "active" : ""}`}
                  onClick={() => setViewLayout(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="topbar-right">
          {cells.length > 0 &&
            (isRunningAny ? (
              <button
                className="pill pill-danger"
                onClick={() => invoke("cancel_execution").catch(() => {})}
              >
                <Square size={12} /> Detener (SIGINT)
              </button>
            ) : staleCount > 0 ? (
              <button className="pill pill-stale" onClick={runStaleCells}>
                ⚡ Run Stale ({staleCount})
              </button>
            ) : (
              <span className="pill pill-ok">● Sincronizado</span>
            ))}

          {cells.length > 0 && (
            <button
              className={`pill ${sampleMode ? "pill-stale-soft" : ""}`}
              onClick={() => setSampleMode((s) => !s)}
            >
              {sampleMode
                ? `Sample: ${(settings.sampleLimit / 1000).toFixed(0)}k ▾`
                : "Dataset: Full ▾"}
            </button>
          )}

          <div className="popover-anchor">
            <button
              className={`pill ${isRunningAny ? "pill-stale-soft" : "pill-muted"}`}
              title="Abrir Monitor de CPU / RAM en vivo"
              onClick={() => {
                setShowMonitor((v) => !v);
                setShowPyPicker(false);
              }}
            >
              {worker.running
                ? isRunningAny
                  ? `CPU ${(worker.cpu_pct ?? 0).toFixed(0)}% · ${worker.rss_mb} MB · ⏱ ${runElapsedSec.toFixed(1)}s`
                  : `${worker.rss_mb} MB RAM · ${(worker.cpu_pct ?? 0).toFixed(0)}% CPU`
                : "Iniciando..."}
            </button>
            {showMonitor && (
              <div className="topbar-popover">
                <div className="popover-title">Monitor de Recursos (Árbol Worker)</div>
                <div className="metrics-grid">
                  <div>
                    <span className="m-lbl">CPU Actual</span>
                    <strong>{(worker.cpu_pct ?? 0).toFixed(1)}%</strong>
                  </div>
                  <div>
                    <span className="m-lbl">RAM Actual</span>
                    <strong>{worker.rss_mb} MB</strong>
                  </div>
                  <div>
                    <span className="m-lbl">Pico RAM</span>
                    <strong>{peakRssMb.toFixed(1)} MB</strong>
                  </div>
                </div>
                {metricsHistory.length > 1 && (
                  <div className="spark-box">
                    <span className="m-lbl">RAM (MB) — últimos {metricsHistory.length} ticks</span>
                    <svg viewBox="0 0 220 44" className="spark-svg">
                      <polyline
                        fill="none"
                        stroke="#14B8A6"
                        strokeWidth="2"
                        points={metricsHistory
                          .map((pt, i) => {
                            const maxR = Math.max(
                              100,
                              ...metricsHistory.map((m) => m.rss)
                            );
                            const x = (i / Math.max(1, metricsHistory.length - 1)) * 220;
                            const y = 40 - (pt.rss / maxR) * 34;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(" ")}
                      />
                    </svg>
                  </div>
                )}
                <div className="popover-actions">
                  <button
                    className="mini-action-btn"
                    onClick={async () => {
                      await invoke("reset_worker_memory").catch(() => {});
                      setVars([]);
                      setConnections([]);
                      setPeakRssMb(0);
                      setCells((prev) =>
                        prev.map((c) =>
                          c.cell_type === "md"
                            ? c
                            : { ...c, status: "stale", lastRunHash: undefined }
                        )
                      );
                      showToast("Memoria RAM del worker liberada");
                    }}
                  >
                    Liberar RAM
                  </button>
                  <button
                    className="mini-action-btn danger-btn"
                    onClick={async () => {
                      const st = await invoke<WorkerStatus>("force_kill_worker");
                      setWorker(st);
                      setVars([]);
                      setConnections([]);
                      setPeakRssMb(0);
                      setShowMonitor(false);
                      showToast("Worker reiniciado con SIGKILL");
                    }}
                  >
                    Forzar cierre (SIGKILL)
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="popover-anchor">
            <button
              className="pill"
              title="Clic para cambiar versión de Python"
              disabled={!!switchingPy}
              onClick={() => {
                setShowPyPicker((v) => !v);
                setShowMonitor(false);
              }}
            >
              {switchingPy
                ? `Cambiando a ${switchingPy}...`
                : `Python ${worker.python_version ?? "..."} · ${worker.env_label ?? "Base"} ▾`}
            </button>
            {showPyPicker && (
              <div className="topbar-popover py-picker">
                <div className="popover-title">Cambiar versión de Python (uv)</div>
                {(["3.11", "3.12", "3.13", "3.14"] as const).map((ver) => (
                  <button
                    key={ver}
                    className={`py-opt ${worker.python_version?.startsWith(ver) ? "current" : ""}`}
                    onClick={() => handleSwitchPythonVersion(ver)}
                  >
                    <span>Python {ver}</span>
                    {worker.python_version?.startsWith(ver) && <span>● Activa</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="icon-btn"
            title="Reiniciar worker"
            onClick={() =>
              invoke<WorkerStatus>("restart_worker")
                .then((s) => {
                  setWorker(s);
                  setVars([]);
                  setConnections([]);
                  setInspectedVarOverride(null);
                  setCells((prev) =>
                    prev.map((c) =>
                      c.cell_type === "md"
                        ? c
                        : { ...c, status: "stale", lastRunHash: undefined }
                    )
                  );
                })
                .catch(() => {})
            }
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </header>

      {toast && <div className="toast-bar">{toast}</div>}

      <div className="workspace">
        {/* Colab-style Left Icon Rail */}
        <aside className="icon-rail">
          <div className="rail-group">
            <button
              className={`rail-btn ${drawerOpen && railTab === "outline" ? "active" : ""}`}
              title="Índice (Cmd+B)"
              onClick={() => toggleRailTab("outline")}
            >
              <ListTree size={17} />
            </button>
            <button
              className={`rail-btn ${drawerOpen && railTab === "files" ? "active" : ""}`}
              title="Archivos por tipo (Cmd+B)"
              onClick={() => {
                toggleRailTab("files");
                refreshFiles();
              }}
            >
              <FolderOpen size={17} />
            </button>
            <button
              className={`rail-btn ${drawerOpen && railTab === "vars" ? "active" : ""}`}
              title="Variables en RAM"
              onClick={() => {
                toggleRailTab("vars");
                refreshVars();
              }}
            >
              <Database size={17} />
            </button>
            <button
              className={`rail-btn ${drawerOpen && railTab === "connections" ? "active" : ""}`}
              title="Conexiones DB (SQLite / Postgres / MySQL)"
              onClick={() => {
                toggleRailTab("connections");
                refreshConnections();
              }}
            >
              <KeyRound size={17} />
            </button>
          </div>
          <div className="rail-group">
            <button
              className={`rail-btn ${terminalOpen ? "active" : ""}`}
              title="Terminal integrada (Ctrl+`)"
              onClick={() => setTerminalOpen((o) => !o)}
            >
              <TerminalSquare size={17} />
            </button>
            <button
              className={`rail-btn ${drawerOpen && railTab === "packages" ? "active" : ""}`}
              title="Librerías (uv · PyPI)"
              onClick={() => toggleRailTab("packages")}
            >
              <Package size={17} />
            </button>
            <button
              className={`rail-btn profile-btn ${drawerOpen && railTab === "settings" ? "active" : ""}`}
              title="Configuración y Entornos"
              onClick={() => toggleRailTab("settings")}
            >
              <Settings size={16} />
            </button>
          </div>
        </aside>

        {/* Context Drawer + Drag Handle */}
        {drawerOpen && (
          <>
            <aside className="drawer" style={{ width: drawerWidth }}>
              {railTab === "files" && (
                <div className="drawer-body">
                  <div className="drawer-head-row">
                    <div className="drawer-title">ARCHIVOS POR TIPO</div>
                    <button className="mini-action-btn" onClick={handleOpenFolder}>
                      Carpeta
                    </button>
                  </div>
                  {workspaceDir ? (
                    <div className="folder-pill" title={workspaceDir}>
                      📁 {workspaceDir.split("/").pop() || workspaceDir}
                    </div>
                  ) : (
                    <div className="empty-hint">
                      Elegí una carpeta de proyecto para ver tus datasets y notebooks aquí.
                    </div>
                  )}

                  {workspaceDir &&
                    (["dataset", "document", "export"] as const).map((cat) => {
                      const list = files
                        .filter((f) => f.category === cat)
                        .sort((a, b) =>
                          a.name.localeCompare(b.name, undefined, { numeric: true })
                        );
                      const isCollapsed = !!collapsedFileGroups[cat];
                      const label =
                        cat === "dataset"
                          ? "DATASETS"
                          : cat === "document"
                            ? "DOCUMENTOS"
                            : "EXPORTADOS";
                      return (
                        <div key={cat} className="file-group">
                          <button
                            className="file-group-head"
                            onClick={() =>
                              setCollapsedFileGroups((prev) => ({
                                ...prev,
                                [cat]: !prev[cat],
                              }))
                            }
                          >
                            {isCollapsed ? (
                              <ChevronRight size={12} />
                            ) : (
                              <ChevronDown size={12} />
                            )}
                            <span>
                              {label} ({list.length})
                            </span>
                          </button>
                          {!isCollapsed &&
                            (list.length === 0 ? (
                              <div className="file-empty">Vacío</div>
                            ) : (
                              <div className="file-rows">
                                {list.map((f) => (
                                  <button
                                    key={f.path}
                                    className={`file-row ${
                                      docPath === f.path ? "selected" : ""
                                    }`}
                                    title={
                                      cat === "dataset"
                                        ? `${f.name} — clic para insertar SQL`
                                        : f.path
                                    }
                                    onClick={() => {
                                      if (cat === "document") {
                                        openDocumentFromPath(f.path);
                                      } else if (cat === "dataset") {
                                        const varHint = f.name
                                          .replace(/\.[^.]+$/, "")
                                          .replace(/[^a-zA-Z0-9_]/g, "_");
                                        addCell(
                                          "sql",
                                          undefined,
                                          `SELECT *\nFROM '${f.name}'`,
                                          `df_${varHint}`
                                        );
                                        showToast(`Celda SQL creada para ${f.name}`);
                                      }
                                    }}
                                  >
                                    {cat === "dataset" ? (
                                      <Table2 size={13} className="file-ic sql" />
                                    ) : cat === "document" ? (
                                      <FileCode size={13} className="file-ic py" />
                                    ) : (
                                      <FileText size={13} className="file-ic md" />
                                    )}
                                    <span className="file-row-name">{f.name}</span>
                                    <span className="file-row-size">
                                      {formatBytes(f.size_bytes)}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            ))}
                        </div>
                      );
                    })}
                  <div className="drawer-footer">Ocultos: .venv, __pycache__</div>
                </div>
              )}

              {railTab === "vars" && (
                <div className="drawer-body">
                  <div className="drawer-title">EN MEMORIA (RAM)</div>
                  {vars.length === 0 ? (
                    <div className="empty-hint">
                      Ejecutá una celda SQL o Python para ver variables en RAM.
                    </div>
                  ) : (
                    vars.map((v) => (
                      <button
                        key={v.name}
                        className={`drawer-item ${v.is_tabular ? "clickable" : ""}`}
                        onClick={() => {
                          if (v.is_tabular) {
                            loadTablePage(v.name, 0, null, "asc");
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
              )}

              {railTab === "connections" && (
                <div className="drawer-body">
                  <div className="drawer-title">CONEXIONES DB (ATTACH)</div>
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
                      placeholder="Alias (ej. prod_pg)"
                    />
                    <div className="conn-input-row">
                      <input
                        type={dbType === "postgres" || dbType === "mysql" ? "password" : "text"}
                        value={dbConnStr}
                        onChange={(e) => setDbConnStr(e.target.value)}
                        placeholder={
                          dbType === "sqlite" || dbType === "duckdb"
                            ? "Ruta al archivo..."
                            : "host=... dbname=... user=... password=..."
                        }
                      />
                      {(dbType === "sqlite" || dbType === "duckdb") && (
                        <button
                          className="mini-action-btn"
                          onClick={handlePickSqliteFile}
                        >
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
                      <span>Solo lectura (READ_ONLY)</span>
                    </label>
                    <button
                      className="pkg-install-btn"
                      disabled={dbBusy || !dbAlias.trim() || !dbConnStr.trim()}
                      onClick={handleAttachDb}
                    >
                      <Plug size={11} /> {dbBusy ? "Conectando..." : "Conectar (ATTACH)"}
                    </button>
                  </div>

                  <div className="drawer-section">
                    <div className="section-head">
                      ACTIVAS ({connections.length})
                    </div>
                    {connections.length === 0 ? (
                      <div className="empty-hint">
                        Sin bases externas conectadas. DuckDB local siempre está activo.
                      </div>
                    ) : (
                      connections.map((c) => (
                        <div key={c.alias} className="drawer-item">
                          <div className="drawer-head-row">
                            <span className="item-name">
                              ● {c.alias} ({c.db_type})
                            </span>
                            <button
                              className="cell-mini-btn danger"
                              title="Desconectar"
                              onClick={async () => {
                                await invoke("detach_db", { alias: c.alias });
                                await refreshConnections();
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
                                addCell(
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
              )}

              {railTab === "packages" && (
                <div className="drawer-body">
                  <div className="drawer-title">LIBRERÍAS (UV · PYPI)</div>
                  <div className="pkg-search">
                    <Search size={13} />
                    <input
                      value={pkgQuery}
                      onChange={(e) => setPkgQuery(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleInstallPkg()}
                      placeholder="ej. plotly, seaborn, scikit-learn..."
                    />
                  </div>
                  <button
                    className="pkg-install-btn"
                    disabled={!pkgQuery.trim() || !!pkgBusy}
                    onClick={handleInstallPkg}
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
              )}

              {railTab === "outline" && (
                <div className="drawer-body">
                  <div className="drawer-head-row">
                    <div className="drawer-title">ÍNDICE</div>
                    <button
                      className={`mini-action-btn outline-filter-btn ${
                        outlineOnlyHeadings ? "active" : ""
                      }`}
                      onClick={() => setOutlineOnlyHeadings((v) => !v)}
                      title="Mostrar solo encabezados Markdown (#, ##, ###)"
                    >
                      Títulos
                    </button>
                  </div>
                  {cells.length === 0 ? (
                    <div className="empty-hint">Abrí o creá un documento.</div>
                  ) : (
                    (() => {
                      const allEntries = buildOutlineItems(cells);
                      const visibleEntries = outlineOnlyHeadings
                        ? allEntries.filter((e) => e.isHeading)
                        : allEntries;

                      if (visibleEntries.length === 0) {
                        return (
                          <div className="empty-hint">
                            Sin títulos Markdown (#). Desactivá «Títulos» para ver todas las celdas.
                          </div>
                        );
                      }

                      return (
                        <div className="outline-rows">
                          {visibleEntries.map((entry) => {
                            const { cell, index, label, isHeading, isProse, indentLevel, badge } =
                              entry;
                            const isSelected = activeId === cell.id;
                            const num = String(index + 1).padStart(2, "0");
                            const statusTooltip =
                              cell.status === "error"
                                ? " · Error"
                                : cell.status === "stale"
                                  ? " · Desactualizada"
                                  : cell.status === "running"
                                    ? " · Ejecutando"
                                    : "";
                            return (
                              <button
                                key={cell.id}
                                className={`outline-row ${isSelected ? "selected" : ""} ${
                                  isHeading ? "is-heading" : ""
                                } ${isProse ? "is-prose" : ""}`}
                                style={{ paddingLeft: `${8 + indentLevel * 10}px` }}
                                title={`#${num} · ${cell.cell_type.toUpperCase()}${statusTooltip} — ${label}`}
                                onClick={() => {
                                  setActiveId(cell.id);
                                  setInspectedVarOverride(null);
                                  const el = document.getElementById(`cell-${cell.id}`);
                                  if (el) {
                                    el.scrollIntoView({ behavior: "smooth", block: "center" });
                                  }
                                }}
                              >
                                {badge && (
                                  <span className={`outline-badge badge-${badge.toLowerCase()}`}>
                                    {badge}
                                  </span>
                                )}
                                <span className="outline-label">{label}</span>
                                {cell.status === "error" && (
                                  <span className="outline-dot dot-error" aria-label="Error" />
                                )}
                                {cell.status === "stale" && (
                                  <span className="outline-dot dot-stale" aria-label="Stale" />
                                )}
                                {cell.status === "running" && (
                                  <span className="outline-dot dot-running" aria-label="Running" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {railTab === "settings" && (
                <div className="drawer-body">
                  <div className="drawer-title">CONFIGURACIÓN</div>

                  <div className="section-head">APARIENCIA</div>
                  <div className="setting-group">
                    <label>Tema visual</label>
                    <select
                      value={settings.theme}
                      onChange={(e) =>
                        setSettings((s) => ({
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
                        setSettings((s) => ({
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
                        setSettings((s) => ({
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
                        setSettings((s) => ({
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
                        setSettings((s) => ({ ...s, wordWrap: e.target.checked }))
                      }
                    />
                    <span>Ajuste automático de línea</span>
                  </label>

                  <div className="section-head">EJECUCIÓN Y DATOS</div>
                  <div className="setting-group">
                    <label>Python base para proyectos nuevos</label>
                    <select
                      value={settings.defaultPythonVersion}
                      onChange={(e) => {
                        const v = e.target.value as "3.11" | "3.12" | "3.13" | "3.14";
                        setSettings((s) => ({ ...s, defaultPythonVersion: v }));
                        setEnvPyVersion(v);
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
                        setSettings((s) => ({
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
                        setSettings((s) => ({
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
                        setSettings((s) => ({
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
                        {worker.env_label ?? "Base"} · Python{" "}
                        {worker.python_version ?? "..."}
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
                          setEnvPyVersion(
                            e.target.value as "3.11" | "3.12" | "3.13" | "3.14"
                          )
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
                      onClick={() => handleInitProjectEnv(envPyVersion)}
                    >
                      {envBusy
                        ? "Creando .venv con uv..."
                        : `Crear / usar .venv (Python ${envPyVersion})`}
                    </button>
                    {worker.env_label && worker.env_label !== "Base" && (
                      <button
                        className="mini-action-btn"
                        disabled={envBusy}
                        onClick={handleUseBaseEnv}
                      >
                        Volver al entorno por defecto (Base)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </aside>
            <div
              className="resize-handle"
              title="Arrastrar para redimensionar"
              onMouseDown={startDrawerResize}
              onDoubleClick={() => setDrawerWidth(235)}
            />
          </>
        )}

        {/* Main Area: Welcome Screen (zero mocks!) OR Resizable Split Panes + Integrated Terminal */}
        <div className="main-stage">
        {cells.length === 0 ? (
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
                <button className="welcome-btn primary" onClick={handleOpenFolder}>
                  <FolderOpen size={18} />
                  <div>
                    <strong>Abrir carpeta de proyecto</strong>
                    <span>Agrupa tus CSV/Parquet y notebooks con entorno propio</span>
                  </div>
                </button>
                <button className="welcome-btn" onClick={handleOpenFileDialog}>
                  <FolderInput size={18} />
                  <div>
                    <strong>Abrir archivo (.py / .ipynb)</strong>
                    <span>Compatible con notebooks de Jupyter y Google Colab</span>
                  </div>
                </button>
                <button className="welcome-btn" onClick={createBlankDocument}>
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
        ) : (
          <div className="panes-area">
            {/* Middle Cells Column */}
            {viewLayout !== "result" && (
              <main
                className="cells-col"
                style={
                  viewLayout === "both"
                    ? { width: `${splitPct}%`, flex: "none" }
                    : { width: "100%", flex: 1 }
                }
              >
                <div className="col-header">
                  <span>CELDAS DEL DOCUMENTO</span>
                  <span className="col-hint">
                    {cells.length} celdas · Shift+Enter corre y avanza
                  </span>
                </div>

                <div className="cells-list">
                  {cells.map((cell, i) => {
                    const num = String(i + 1).padStart(2, "0");
                    const isActive = activeId === cell.id;

                    if (cell.cell_type === "md" && !cell.editingMd) {
                      return (
                        <div key={cell.id} id={`cell-${cell.id}`} className="cell-wrap">
                          <div
                            className="md-rendered"
                            onClick={() => {
                              setActiveId(cell.id);
                              setCells((prev) =>
                                prev.map((c) =>
                                  c.id === cell.id ? { ...c, editingMd: true } : c
                                )
                              );
                            }}
                          >
                            <span className="cell-num">{num}</span>
                            <div className="md-rendered-body">
                              {cell.content.trim() ? (
                                <MarkdownView
                                  content={cell.content}
                                  className="md-compact"
                                />
                              ) : (
                                <span className="empty-hint">
                                  (Markdown vacío — clic para editar)
                                </span>
                              )}
                            </div>
                            <button
                              className="cell-mini-btn danger"
                              title="Eliminar celda"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteCell(cell.id);
                              }}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={cell.id} id={`cell-${cell.id}`} className="cell-wrap">
                        <div
                          className={`cell-card ${isActive ? "active" : ""} ${
                            cell.status === "error" ? "error" : ""
                          }`}
                          onClick={() => {
                            setActiveId(cell.id);
                            setInspectedVarOverride(null);
                          }}
                        >
                          <div className="cell-head">
                            <div className="cell-head-left">
                              <span className={`cell-num ${isActive ? "active" : ""}`}>
                                {num}
                              </span>
                              <button
                                className={`type-badge type-${cell.cell_type}`}
                                title="Clic para cambiar tipo (PY / SQL / MD)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  cycleCellType(cell.id);
                                }}
                              >
                                {cell.cell_type.toUpperCase()}
                              </button>
                              {cell.cell_type === "sql" && (
                                <input
                                  className="out-var-input"
                                  value={cell.out_var ?? ""}
                                  onChange={(e) => {
                                    setDirty(true);
                                    setCells((prev) =>
                                      prev.map((c) =>
                                        c.id === cell.id
                                          ? {
                                              ...c,
                                              out_var: e.target.value,
                                              status: "stale",
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  placeholder="→ variable"
                                />
                              )}
                            </div>
                            <div className="cell-head-right">
                              {cell.status === "running" && (
                                <span className="status-running">Corriendo...</span>
                              )}
                              {cell.status === "fresh" && cell.result && (
                                <span className="status-ok">
                                  ✓ {cell.result.duration_ms} ms
                                </span>
                              )}
                              {cell.status === "stale" && (
                                <span className="status-stale">⚠ Stale</span>
                              )}
                              {cell.status === "error" && (
                                <span className="status-err">✕ Error</span>
                              )}

                              <div className="cell-crud">
                                <button
                                  className="cell-mini-btn"
                                  title="Subir celda"
                                  disabled={i === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCell(cell.id, -1);
                                  }}
                                >
                                  <ArrowUp size={11} />
                                </button>
                                <button
                                  className="cell-mini-btn"
                                  title="Bajar celda"
                                  disabled={i === cells.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCell(cell.id, 1);
                                  }}
                                >
                                  <ArrowDown size={11} />
                                </button>
                                <button
                                  className="cell-mini-btn"
                                  title="Duplicar celda"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    duplicateCell(cell.id);
                                  }}
                                >
                                  <Copy size={11} />
                                </button>
                                <button
                                  className="cell-mini-btn danger"
                                  title="Eliminar celda"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteCell(cell.id);
                                  }}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>

                              {cell.cell_type === "md" ? (
                                <button
                                  className="run-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCells((prev) =>
                                      prev.map((c) =>
                                        c.id === cell.id
                                          ? { ...c, editingMd: false }
                                          : c
                                      )
                                    );
                                  }}
                                >
                                  OK
                                </button>
                              ) : (
                                <button
                                  className={`run-btn ${cell.status === "stale" ? "stale" : ""}`}
                                  title="Ejecutar celda (Cmd+Enter)"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    runCell(cell.id);
                                  }}
                                >
                                  <Play size={11} />
                                </button>
                              )}
                            </div>
                          </div>

                          {cell.cell_type === "md" && (
                            <div className="md-toolbar">
                              {[
                                ["H1", "# "],
                                ["H2", "## "],
                                ["B", "**texto**"],
                                ["I", "*texto*"],
                                ["Lista", "\n- "],
                                ["Código", "`código`"],
                                ["LaTeX $$", "\n$$\n\\sum_{i=1}^{n} x_i\n$$\n"],
                              ].map(([lbl, snippet]) => (
                                <button
                                  key={lbl}
                                  className="md-tool-btn"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateCellContent(
                                      cell.id,
                                      cell.content
                                        ? `${cell.content}${snippet}`
                                        : snippet.trimStart()
                                    );
                                  }}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>
                          )}

                          <CodeCellEditor
                            value={cell.content}
                            cellType={cell.cell_type}
                            sqlSchema={sqlSchema}
                            workspaceFiles={files.map((f) => f.name)}
                            showLineNumbers={settings.showLineNumbers}
                            wordWrap={settings.wordWrap}
                            onChange={(next) => updateCellContent(cell.id, next)}
                            onRun={() => runCell(cell.id)}
                            onRunAndAdvance={() =>
                              runCell(cell.id, undefined, true)
                            }
                            onFocus={() => setActiveId(cell.id)}
                          />

                          {cell.cell_type !== "md" && (
                            <div
                              className={`cell-console-strip ${
                                cell.status === "error" ? "is-error" : ""
                              }`}
                            >
                              <button
                                className="strip-toggle"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCells((prev) =>
                                    prev.map((c) =>
                                      c.id === cell.id
                                        ? {
                                            ...c,
                                            consoleExpanded: !c.consoleExpanded,
                                          }
                                        : c
                                    )
                                  );
                                }}
                              >
                                <span>
                                  {cell.status === "error"
                                    ? `${cell.consoleExpanded ? "▾" : "▸"} Error · ${cell.result?.error_type}: ${cell.result?.error_msg}`
                                    : cell.result?.stdout
                                      ? `${cell.consoleExpanded ? "▾" : "▸"} Consola · ${cell.result.stdout.trim().split("\n")[0]}`
                                      : `${cell.consoleExpanded ? "▾" : "▸"} Consola · OK (0 errores)`}
                                </span>
                                <span className="strip-action">
                                  {cell.consoleExpanded ? "Ocultar" : "Ver"}
                                </span>
                              </button>
                              {cell.consoleExpanded && (
                                <div className="strip-detail-wrap">
                                  {(() => {
                                    const missingPkg = extractMissingPackage(
                                      cell.result
                                    );
                                    if (!missingPkg) return null;
                                    return (
                                      <div className="quick-install-row">
                                        <span>
                                          Falta el paquete <code>{missingPkg}</code>
                                        </span>
                                        <button
                                          className="quick-install-btn"
                                          disabled={!!pkgBusy}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleQuickInstall(cell.id, missingPkg);
                                          }}
                                        >
                                          {pkgBusy === missingPkg
                                            ? `Instalando ${missingPkg}...`
                                            : `+ Instalar ${missingPkg} y re-ejecutar`}
                                        </button>
                                      </div>
                                    );
                                  })()}
                                  <pre className="strip-body">
                                    {cell.result?.traceback ||
                                      cell.result?.stdout ||
                                      "(Sin salida de consola)"}
                                  </pre>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Basic numeric summary ONLY in the editor cell (not in Document Preview) */}
                          {cell.cell_type !== "md" &&
                            cell.result?.ok &&
                            cell.result.kind === "table" &&
                            cell.result.numeric_stats &&
                            cell.result.numeric_stats.length > 0 && (
                              <div className="cell-stats-strip">
                                <button
                                  className="strip-toggle"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCells((prev) =>
                                      prev.map((c) =>
                                        c.id === cell.id
                                          ? { ...c, statsExpanded: !c.statsExpanded }
                                          : c
                                      )
                                    );
                                  }}
                                >
                                  <span>
                                    {cell.statsExpanded ? "▾" : "▸"} Resumen datos (
                                    {cell.result.numeric_stats.length} cols numéricas · mean /
                                    min / max)
                                  </span>
                                  <span className="strip-action">
                                    {cell.statsExpanded ? "Ocultar" : "Ver"}
                                  </span>
                                </button>
                                {cell.statsExpanded && (
                                  <div className="stats-mini-wrap">
                                    <table className="stats-mini-table">
                                      <thead>
                                        <tr>
                                          <th>Columna</th>
                                          <th>Promedio</th>
                                          <th>Mín</th>
                                          <th>Máx</th>
                                          <th>Desv.</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {cell.result.numeric_stats.map((st) => (
                                          <tr key={st.name}>
                                            <td className="stat-col-name">{st.name}</td>
                                            <td>{st.mean ?? "—"}</td>
                                            <td>{st.min ?? "—"}</td>
                                            <td>{st.max ?? "—"}</td>
                                            <td>{st.std ?? "—"}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            )}
                        </div>

                        <div className="insert-between">
                          <button onClick={() => addCell("py", i + 1)}>
                            <Plus size={10} /> Python
                          </button>
                          <button onClick={() => addCell("sql", i + 1)}>
                            <Plus size={10} /> SQL
                          </button>
                          <button onClick={() => addCell("md", i + 1)}>
                            <Plus size={10} /> MD
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="add-bar">
                  <button className="add-btn py" onClick={() => addCell("py")}>
                    + Python
                  </button>
                  <button className="add-btn sql" onClick={() => addCell("sql")}>
                    + SQL
                  </button>
                  <button className="add-btn md" onClick={() => addCell("md")}>
                    + Markdown
                  </button>
                </div>
              </main>
            )}

            {viewLayout === "both" && (
              <div
                className="resize-handle"
                title="Arrastrar para redimensionar (doble clic para 50/50)"
                onMouseDown={startSplitResize}
                onDoubleClick={() => setSplitPct(50)}
              />
            )}

            {/* Right Live Document Preview / Cell Inspector */}
            {viewLayout !== "code" && (
              <section className="inspector">
                <div className="inspector-head">
                  <div className="mode-switch">
                    <button
                      className={`tab-btn ${rightMode === "document" ? "active" : ""}`}
                      onClick={() => setRightMode("document")}
                    >
                      Vista Documento
                    </button>
                    <button
                      className={`tab-btn ${rightMode === "inspector" ? "active" : ""}`}
                      onClick={() => setRightMode("inspector")}
                    >
                      Inspector{" "}
                      {inspectedVarOverride?.var_name
                        ? `[${inspectedVarOverride.var_name}]`
                        : `[${String(inspectedIndex).padStart(2, "0")}]`}
                    </button>
                  </div>

                  {rightMode === "inspector" ? (
                    <div className="pin-grp">
                      <button
                        className={`pin-btn ${pinnedId ? "pinned" : ""}`}
                        onClick={() =>
                          setPinnedId((p) => (p ? null : inspectedCell?.id ?? null))
                        }
                      >
                        <Pin size={11} />
                        {pinnedId
                          ? `Fijado en [${String(inspectedIndex).padStart(2, "0")}]`
                          : "Fijar"}
                      </button>
                      {pinnedId && pinnedId !== activeId && (
                        <button
                          className="jump-btn"
                          onClick={() => setPinnedId(null)}
                        >
                          Ver activa [{String(activeIndex).padStart(2, "0")}]
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="insp-meta">Preview en vivo del informe</span>
                  )}
                </div>

                {rightMode === "document" ? (
                  <div className="doc-preview">
                    {cells.map((cell, idx) => {
                      const num = String(idx + 1).padStart(2, "0");
                      const isFocused = cell.id === activeId;

                      if (cell.cell_type === "md") {
                        return (
                          <article
                            key={cell.id}
                            id={`preview-${cell.id}`}
                            className={`preview-block preview-md ${isFocused ? "focused" : ""}`}
                            onClick={() => setActiveId(cell.id)}
                          >
                            <MarkdownView content={cell.content} />
                          </article>
                        );
                      }

                      const res = cell.result;
                      const imgs = getImages(res);
                      return (
                        <article
                          key={cell.id}
                          id={`preview-${cell.id}`}
                          className={`preview-block ${isFocused ? "focused" : ""}`}
                          onClick={() => setActiveId(cell.id)}
                        >
                          <div className="preview-block-head">
                            <span className="preview-ref">
                              [{num}]{" "}
                              {res?.var_name ||
                                cell.out_var ||
                                cell.cell_type.toUpperCase()}
                            </span>
                            <div className="preview-actions">
                              {res?.is_sampled && (
                                <span className="preview-sample-tag">
                                  Muestra {res.total_rows?.toLocaleString()} /{" "}
                                  {res.full_row_count?.toLocaleString()}
                                </span>
                              )}
                              {res?.kind === "table" && (
                                <>
                                  <select
                                    className="rows-select"
                                    value={previewRowLimit}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) =>
                                      setPreviewRowLimit(
                                        Number(e.target.value) as 10 | 20 | 30
                                      )
                                    }
                                    title="Cantidad de filas visibles"
                                  >
                                    <option value={10}>10 filas</option>
                                    <option value={20}>20 filas</option>
                                    <option value={30}>30 filas</option>
                                  </select>
                                  <button
                                    className="preview-expand"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveId(cell.id);
                                      setPinnedId(null);
                                      setInspectedVarOverride(null);
                                      setTablePage({
                                        offset: 0,
                                        limit: previewRowLimit,
                                        sortBy: null,
                                        sortDir: "asc",
                                      });
                                      setRightMode("inspector");
                                      setInspectorTab("table");
                                    }}
                                  >
                                    Inspeccionar ↗
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {!res ? (
                            <div className="preview-pending">
                              <span>Pendiente de ejecución</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runCell(cell.id);
                                }}
                              >
                                ▶ Ejecutar hasta aquí
                              </button>
                            </div>
                          ) : !res.ok ? (
                            <div className="preview-err-note">
                              <span>
                                ✕ Error en celda {num} ({res.error_type}) — revisá la
                                consola en el bloque izquierdo.
                              </span>
                              {(() => {
                                const missingPkg = extractMissingPackage(res);
                                if (!missingPkg) return null;
                                return (
                                  <button
                                    className="quick-install-btn"
                                    disabled={!!pkgBusy}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQuickInstall(cell.id, missingPkg);
                                    }}
                                  >
                                    {pkgBusy === missingPkg
                                      ? `Instalando ${missingPkg}...`
                                      : `+ Instalar ${missingPkg} y re-ejecutar`}
                                  </button>
                                );
                              })()}
                            </div>
                          ) : (
                            <>
                              {imgs.length > 0 && (
                                <div className="charts-wrap">
                                  {imgs.map((b64, iIdx) => (
                                    <img
                                      key={iIdx}
                                      src={`data:image/png;base64,${b64}`}
                                      alt={`Gráfico ${num}-${iIdx + 1}`}
                                      title="Clic para ampliar"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setLightboxImg(b64);
                                      }}
                                    />
                                  ))}
                                </div>
                              )}

                              {res.kind === "html" && res.html_output && (
                                <AutoHeightHtmlFrame
                                  id={`doc-${cell.id}`}
                                  html={res.html_output}
                                />
                              )}

                              {res.kind === "table" && (
                                <div className="preview-table-wrap">
                                  <div className="preview-table-scroll">
                                    <table>
                                      <thead>
                                        <tr>
                                          {(res.columns ?? []).map((col) => (
                                            <th key={col.name}>
                                              <div className="th-name">{col.name}</div>
                                              <div className="th-meta">{col.dtype}</div>
                                            </th>
                                          ))}
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {(res.rows ?? [])
                                          .slice(0, previewRowLimit)
                                          .map((row, rIdx) => (
                                            <tr key={rIdx}>
                                              {row.map((val, cIdx) => (
                                                <td key={cIdx}>
                                                  {val === null ? (
                                                    <span className="null-val">null</span>
                                                  ) : (
                                                    String(val)
                                                  )}
                                                </td>
                                              ))}
                                            </tr>
                                          ))}
                                      </tbody>
                                    </table>
                                  </div>
                                  {(res.total_rows ?? 0) > previewRowLimit && (
                                    <div className="preview-more">
                                      Mostrando {previewRowLimit} de{" "}
                                      {res.total_rows?.toLocaleString()} filas · Tocá
                                      Inspeccionar para paginar y ordenar
                                    </div>
                                  )}
                                </div>
                              )}

                              {res.kind === "value" && (
                                <div className="preview-kpi">
                                  <span className="kpi-value">{res.value_repr}</span>
                                  <span className="kpi-type">{res.value_type}</span>
                                </div>
                              )}

                              {res.kind === "empty" && imgs.length === 0 && (
                                <div className="preview-muted">
                                  Ejecutada sin salida visual ({res.duration_ms} ms)
                                </div>
                              )}
                            </>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {tableOut?.is_sampled && (
                      <div className="sample-banner">
                        <span>
                          ⚡ Modo Muestra · Mostrando{" "}
                          {(tableOut.total_rows ?? 0).toLocaleString()} de{" "}
                          {tableOut.full_row_count?.toLocaleString() ?? "?"} filas
                        </span>
                        <button
                          onClick={() => {
                            setSampleMode(false);
                            if (inspectedCell) runCell(inspectedCell.id, false);
                          }}
                        >
                          Correr completo
                        </button>
                      </div>
                    )}

                    <div className="inspector-tabs">
                      {(
                        [
                          ["table", "Tabla"],
                          ["schema", "Esquema y Nulos"],
                          ["chart", `Visualización (${inspectorImages.length})`],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          className={`tab-btn ${inspectorTab === k ? "active" : ""}`}
                          onClick={() => setInspectorTab(k)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <div className="inspector-content">
                      {!activeInspectorRes ? (
                        <div className="empty-inspector">
                          Presioná <strong>▶</strong> o <code>Cmd+Enter</code> en la celda
                          para ver el resultado en vivo.
                        </div>
                      ) : !activeInspectorRes.ok ? (
                        <pre className="error-panel">
                          {activeInspectorRes.traceback || activeInspectorRes.error_msg}
                        </pre>
                      ) : inspectorTab === "table" && tableOut ? (
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                {(tableOut.columns ?? []).map((col) => {
                                  const canSort = !!tableOut.var_name;
                                  const isSorted = tablePage.sortBy === col.name;
                                  return (
                                    <th
                                      key={col.name}
                                      className={canSort ? "sortable-th" : ""}
                                      onClick={() => {
                                        if (tableOut.var_name) {
                                          handleSortColumn(
                                            tableOut.var_name,
                                            col.name
                                          );
                                        }
                                      }}
                                    >
                                      <div className="th-name">
                                        {col.name}{" "}
                                        {isSorted
                                          ? tablePage.sortDir === "asc"
                                            ? "▲"
                                            : "▼"
                                          : ""}
                                      </div>
                                      <div className="th-meta">
                                        {col.dtype} · {col.null_pct}% ∅
                                      </div>
                                    </th>
                                  );
                                })}
                              </tr>
                            </thead>
                            <tbody>
                              {(tableOut.rows ?? []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((val, cIdx) => (
                                    <td key={cIdx}>
                                      {val === null ? (
                                        <span className="null-val">null</span>
                                      ) : (
                                        String(val)
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : inspectorTab === "schema" && tableOut ? (
                        <div className="schema-list">
                          {(tableOut.columns ?? []).map((col) => (
                            <div key={col.name} className="schema-row">
                              <strong>{col.name}</strong>
                              <span className="th-meta">{col.dtype}</span>
                              <span>{col.null_pct}% nulos</span>
                            </div>
                          ))}
                        </div>
                      ) : activeInspectorRes.kind === "html" &&
                        activeInspectorRes.html_output ? (
                        <AutoHeightHtmlFrame
                          id={`insp-${inspectedCell?.id ?? "active"}`}
                          html={activeInspectorRes.html_output}
                          full
                        />
                      ) : inspectorImages.length > 0 ? (
                        <div className="charts-wrap">
                          {inspectorImages.map((b64, idx) => (
                            <img
                              key={idx}
                              src={`data:image/png;base64,${b64}`}
                              alt={`Gráfico ${idx + 1}`}
                              onClick={() => setLightboxImg(b64)}
                            />
                          ))}
                        </div>
                      ) : activeInspectorRes.kind === "value" ? (
                        <div className="value-card">
                          <div className="value-type">
                            {activeInspectorRes.value_type}
                          </div>
                          <pre>{activeInspectorRes.value_repr}</pre>
                        </div>
                      ) : (
                        <div className="empty-inspector">
                          Celda ejecutada sin salida tabular.
                        </div>
                      )}
                    </div>

                    {inspectorTab === "table" && tableOut && tableOut.var_name && (
                      <div className="pagination-bar">
                        <button
                          disabled={tablePage.offset === 0}
                          onClick={() =>
                            loadTablePage(
                              tableOut.var_name!,
                              Math.max(0, tablePage.offset - tablePage.limit),
                              tablePage.sortBy,
                              tablePage.sortDir
                            )
                          }
                        >
                          ← Anterior
                        </button>
                        <div className="pag-center">
                          <span>
                            Filas {tablePage.offset + 1}–
                            {Math.min(
                              tablePage.offset + tablePage.limit,
                              tableOut.total_rows ?? 0
                            )}{" "}
                            de {(tableOut.total_rows ?? 0).toLocaleString()}
                          </span>
                          <select
                            className="rows-select"
                            value={tablePage.limit}
                            onChange={(e) => {
                              const lim = Number(e.target.value) as 10 | 20 | 30;
                              loadTablePage(
                                tableOut.var_name!,
                                0,
                                tablePage.sortBy,
                                tablePage.sortDir,
                                lim
                              );
                            }}
                          >
                            <option value={10}>10</option>
                            <option value={20}>20</option>
                            <option value={30}>30</option>
                          </select>
                        </div>
                        <button
                          disabled={
                            tablePage.offset + tablePage.limit >=
                            (tableOut.total_rows ?? 0)
                          }
                          onClick={() =>
                            loadTablePage(
                              tableOut.var_name!,
                              tablePage.offset + tablePage.limit,
                              tablePage.sortBy,
                              tablePage.sortDir
                            )
                          }
                        >
                          Siguiente →
                        </button>
                      </div>
                    )}
                  </>
                )}

                <div className="inspector-footer">
                  <span>
                    {activeInspectorRes?.ok
                      ? `✓ ${activeInspectorRes.var_name || `Celda ${String(inspectedIndex).padStart(2, "0")}`} · ${activeInspectorRes.duration_ms} ms`
                      : "Listo"}
                  </span>
                  <span className="muted">
                    {worker.running ? `PID ${worker.pid}` : "Sin worker"}
                  </span>
                </div>
              </section>
            )}
          </div>
        )}

          <TerminalPanel
            visible={terminalOpen}
            height={terminalHeight}
            workspaceDir={workspaceDir}
            theme={settings.theme}
            onResizeStart={startTerminalResize}
            onClose={() => setTerminalOpen(false)}
          />
        </div>
      </div>

      {/* Project .venv Setup Modal when opening a folder without .venv or with a bare venv */}
      {envPrompt && (
        <div className="lightbox" onClick={() => !envBusy && setEnvPrompt(null)}>
          <div
            className="lightbox-card env-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lightbox-head">
              <strong>
                {envPrompt.mode === "bootstrap"
                  ? "Entorno .venv existente detectado"
                  : "Configurar entorno Python para esta carpeta"}
              </strong>
              <button
                className="icon-btn"
                disabled={envBusy}
                onClick={() => setEnvPrompt(null)}
              >
                <X size={14} />
              </button>
            </div>
            {envPrompt.mode === "bootstrap" ? (
              <>
                <p className="env-modal-desc">
                  La carpeta <code>{envPrompt.dir.split("/").pop()}</code> ya tiene un
                  entorno <code>.venv</code> / <code>venv</code> creado, pero le faltan
                  las librerías mínimas del motor (<code>duckdb</code>,{" "}
                  <code>pandas</code>, <code>matplotlib</code>). Podemos instalarlas ahí
                  mismo sin tocar tus demás paquetes, o usar el entorno por defecto.
                </p>
                <div className="env-modal-actions">
                  <button
                    className="pill"
                    disabled={envBusy}
                    onClick={handleUseBaseEnv}
                  >
                    Usar entorno por defecto (Base)
                  </button>
                  <button
                    className="pkg-install-btn"
                    disabled={envBusy}
                    onClick={handleBootstrapExistingVenv}
                  >
                    {envBusy
                      ? "Preparando .venv existente..."
                      : "Instalar motor en este .venv"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="env-modal-desc">
                  La carpeta <code>{envPrompt.dir.split("/").pop()}</code> todavía no
                  tiene un entorno <code>.venv</code> propio. Elegí la versión base de
                  Python para crearlo con <code>uv</code> (incluye DuckDB, Pandas,
                  Polars, PyArrow y Matplotlib), o seguí usando el entorno por defecto.
                </p>
                <div className="setting-group">
                  <label>Versión de Python base</label>
                  <select
                    value={envPyVersion}
                    disabled={envBusy}
                    onChange={(e) =>
                      setEnvPyVersion(
                        e.target.value as "3.11" | "3.12" | "3.13" | "3.14"
                      )
                    }
                  >
                    <option value="3.11">
                      Python 3.11 (máxima compatibilidad de wheels)
                    </option>
                    <option value="3.12">
                      Python 3.12 (recomendado para Data Science)
                    </option>
                    <option value="3.13">Python 3.13</option>
                    <option value="3.14">Python 3.14</option>
                  </select>
                </div>
                <div className="env-modal-actions">
                  <button
                    className="pill"
                    disabled={envBusy}
                    onClick={handleUseBaseEnv}
                  >
                    Usar entorno por defecto (Base)
                  </button>
                  <button
                    className="pkg-install-btn"
                    disabled={envBusy}
                    onClick={() => handleInitProjectEnv(envPyVersion)}
                  >
                    {envBusy
                      ? `Creando .venv (Python ${envPyVersion})...`
                      : `Crear .venv (Python ${envPyVersion})`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Chart Lightbox Zoom Modal */}
      {lightboxImg && (
        <div className="lightbox" onClick={() => setLightboxImg(null)}>
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <span>Vista ampliada del gráfico</span>
              <div className="lightbox-actions">
                <a
                  href={`data:image/png;base64,${lightboxImg}`}
                  download="grafico.png"
                  className="pill"
                >
                  <Download size={12} /> Descargar PNG
                </a>
                <button
                  className="icon-btn"
                  onClick={() => setLightboxImg(null)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            <img
              src={`data:image/png;base64,${lightboxImg}`}
              alt="Gráfico ampliado"
            />
          </div>
        </div>
      )}
    </div>
  );
}
export default App;
