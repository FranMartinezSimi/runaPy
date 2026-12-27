export type CellType = "md" | "sql" | "py" | "html";

export interface TableColumn {
  name: string;
  dtype: string;
  null_pct: number;
}

export interface NumericStat {
  name: string;
  count: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  std: number | null;
}

export interface TableOutput {
  kind: "table";
  var_name: string | null;
  total_rows: number;
  total_cols: number;
  memory_bytes: number;
  offset: number;
  limit: number;
  columns: TableColumn[];
  rows: (string | number | boolean | null)[][];
  sampled?: boolean;
  total_unfiltered?: number | null;
}

export interface ValueOutput {
  kind: "value";
  var_name: string | null;
  type_name: string;
  repr: string;
}

export interface CellError {
  type: string;
  message: string;
  traceback: string;
}

export interface NumericColumnStat {
  name: string;
  count: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  std: number | null;
}

export interface ExecutionResult {
  ok: boolean;
  kind: "table" | "image" | "html" | "value" | "empty";
  var_name?: string | null;
  duration_ms: number;
  stdout: string;
  stderr: string;
  is_sampled?: boolean;
  full_row_count?: number;
  total_rows?: number;
  columns?: TableColumn[];
  numeric_stats?: NumericColumnStat[];
  rows?: (string | number | boolean | null)[][];
  memory_bytes?: number;
  image_png_base64?: string;
  images_png_base64?: string[];
  html_output?: string;
  value_repr?: string;
  value_type?: string;
  error_type?: string;
  error_msg?: string;
  traceback?: string;
}

export interface CellModel {
  id: string;
  cell_type: CellType;
  out_var?: string;
  content: string;
  status: "idle" | "running" | "fresh" | "stale" | "error";
  result?: ExecutionResult;
  lastRunHash?: string;
  consoleExpanded?: boolean;
  statsExpanded?: boolean;
  previewRows?: 10 | 20 | 30;
  editingMd?: boolean;
}

export interface WorkerStatus {
  running: boolean;
  pid: number | null;
  python_version: string | null;
  rss_mb: number;
  cpu_pct?: number;
  socket_path: string;
  env_label?: string;
}

export interface DbConnection {
  alias: string;
  db_type: "sqlite" | "postgres" | "mysql" | "duckdb";
  read_only: boolean;
  tables: string[];
}

export type ThemeId =
  | "dark"
  | "midnight"
  | "dracula"
  | "tokyo-night"
  | "nord"
  | "monokai"
  | "gruvbox"
  | "catppuccin"
  | "solarized-dark"
  | "light";

export type Language = "en" | "es";

export type AiCliProvider =
  | "auto"
  | "claude"
  | "codex"
  | "opencode"
  | "agy"
  | "gemini"
  | "ollama"
  | "custom"
  | "off";

export interface AiCliInfo {
  id: string;
  label: string;
  path: string | null;
  available: boolean;
}

export type SyntaxThemeId =
  | "auto"
  | "one-dark"
  | "tokyo-night"
  | "catppuccin"
  | "gruvbox"
  | "github-light";

export type DocumentViewMode = "cells" | "script";

export interface AppSettings {
  language: Language;
  theme: ThemeId;
  syntaxTheme: SyntaxThemeId;
  editorFontFamily: string;
  editorFontSize: number;
  editorLigatures: boolean;
  terminalFontFamily: string;
  terminalFontSize: number;
  defaultViewMode: "auto" | DocumentViewMode;
  showLineNumbers: boolean;
  wordWrap: boolean;
  lintStrict: boolean;
  defaultPythonVersion: "3.11" | "3.12" | "3.13" | "3.14";
  sqlOutputFormat: "pandas" | "polars";
  sampleLimit: number;
  autoSaveOnRun: boolean;
  aiProvider: AiCliProvider;
  aiModel: string;
  aiCustomCommand: string;
  showTerminalAiLauncher: boolean;
}

export interface WorkspaceVar {
  name: string;
  dtype: string;
  summary: string;
  memory_bytes: number;
  is_tabular: boolean;
  columns?: string[];
}

export interface WorkspaceFile {
  name: string;
  path: string;
  category: "dataset" | "document" | "export" | "other";
  size_bytes: number;
}

export interface DocumentCellPayload {
  id: string;
  cell_type: CellType;
  out_var?: string | null;
  content: string;
}

export interface DocumentFilePayload {
  dependencies: string[];
  cells: DocumentCellPayload[];
}

export type RailTab =
  | "outline"
  | "files"
  | "vars"
  | "connections"
  | "debug"
  | "packages"
  | "settings";

export type RightMode = "document" | "inspector";
export type InspectorTab = "table" | "schema" | "chart";
export type ViewLayout = "code" | "both" | "result";
export type PythonVersionOption = "3.11" | "3.12" | "3.13" | "3.14";

export interface TablePageState {
  offset: number;
  limit: 10 | 20 | 30;
  sortBy: string | null;
  sortDir: "asc" | "desc";
}

export interface EnvPromptState {
  dir: string;
  mode: "create" | "bootstrap";
}

export interface DocumentTab {
  id: string;
  docPath: string | null;
  title: string;
  viewMode: DocumentViewMode;
  rawText: string;
  cells: CellModel[];
  dependencies: string[];
  dirty: boolean;
  activeId: string;
  pinnedId: string | null;
}

export type DebugAction = "continue" | "next" | "stepIn" | "stepOut" | "stop" | "evaluate";

export interface DebugStackFrame {
  id: number;
  name: string;
  file: string;
  cell_id: string | null;
  line: number;
}

export interface DebugLocalVar {
  name: string;
  dtype: string;
  value: string;
  is_tabular: boolean;
}

export interface DebugPausedState {
  paused: boolean;
  reason: string;
  file: string;
  cell_id: string | null;
  line: number;
  stackFrames: DebugStackFrame[];
  locals: DebugLocalVar[];
}

export interface DebugEvalResult {
  ok: boolean;
  dtype?: string;
  value?: string;
  error_type?: string;
  error_msg?: string;
}

