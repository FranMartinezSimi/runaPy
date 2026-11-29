<div align="center">
  <img src="./public/runa-logo.png" alt="Runa" width="84" height="84" />
  <h1>Runa</h1>
  <p><strong>Escribe código. Lee respuestas al instante.</strong></p>
  <p>
    Workbench de escritorio <em>local-first</em>, ultraliviano y de arranque sub-segundo para
    <strong>Python</strong>, <strong>SQL (DuckDB)</strong> y <strong>Markdown + LaTeX</strong>,
    construido con <strong>Tauri v2 (Rust)</strong>, <strong>React / CodeMirror 6</strong> y
    un <strong>worker Python aislado gestionado con <code>uv</code></strong>.
  </p>
  <p>
    <code>~7.6 MiB .dmg</code> · <code>Sin Electron</code> · <code>Sin Jupyter / ZeroMQ</code> · <code>165 Tests</code> · <code>100% Local</code>
  </p>
</div>

---

## Tabla de contenidos

1. [¿Qué es Runa y por qué existe?](#qué-es-runa-y-por-qué-existe)
2. [Filosofía de diseño y decisiones arquitectónicas](#filosofía-de-diseño-y-decisiones-arquitectónicas)
3. [Arquitectura a bajo nivel](#arquitectura-a-bajo-nivel)
4. [Cómo funciona cada subsistema](#cómo-funciona-cada-subsistema)
   - [4.1 Worker Python + DuckDB sobre Unix Domain Socket](#41-worker-python--duckdb-sobre-unix-domain-socket)
   - [4.2 Supervisor de procesos en Rust (POSIX Process Groups)](#42-supervisor-de-procesos-en-rust-posix-process-groups)
   - [4.3 Formato de archivos: `.py` (PEP 723), `.ipynb` y HTML](#43-formato-de-archivos-py-pep-723-ipynb-y-html)
   - [4.4 Gestión de entornos virtuales (`.venv` con `uv`) y memoria](#44-gestión-de-entornos-virtuales-venv-con-uv-y-memoria)
   - [4.5 Compatibilidad con notebooks de Colab / Jupyter (`!pip`, `%magics`)](#45-compatibilidad-con-notebooks-de-colab--jupyter-pip-magics)
   - [4.6 Editor CodeMirror 6 y autocompletado contextual](#46-editor-codemirror-6-y-autocompletado-contextual)
   - [4.7 Terminal integrada real (PTY nativo)](#47-terminal-integrada-real-pty-nativo)
5. [Interfaz y flujo de trabajo](#interfaz-y-flujo-de-trabajo)
6. [Atajos de teclado](#atajos-de-teclado)
7. [Comparativa técnica](#comparativa-técnica)
8. [Estructura del repositorio](#estructura-del-repositorio)
9. [Desarrollo local, pruebas y compilación](#desarrollo-local-pruebas-y-compilación)
10. [Roadmap](#roadmap)

---

## ¿Qué es Runa y por qué existe?

**Runa** nace de una frustración cotidiana en Ciencia de Datos, docencia y desarrollo diario:

- Levantar **JupyterLab** o **VS Code + extensión de Jupyter + Anaconda** solo para abrir un CSV, probar una consulta SQL o correr un notebook de clase implica cientos de megabytes de RAM en reposo, segundos de arranque, kernels ZeroMQ colgados y archivos `.ipynb` en JSON imposibles de revisar en `git diff`.
- Herramientas modernas como **RunJS** demostraron que un flujo **código a la izquierda + resultado vivo a la derecha** es mucho más rápido para iterar, pero no existía un equivalente nativo, liviano y serio enfocado en **Python + SQL analítico (DuckDB) + narrativa Markdown/LaTeX**.

**Runa resuelve exactamente eso:**
- Un binario nativo de **~12.7 MiB** (instalador `.dmg` de **7.6 MiB** en Apple Silicon) que usa el WebView del sistema operativo (WebKit en macOS) en lugar de empaquetar Chromium.
- Un **documento vivo** a la derecha (informe completo de arriba a abajo con tablas, gráficos, HTML interactivo y ecuaciones LaTeX) junto a un **editor de celdas numeradas** a la izquierda.
- **DuckDB embebido** con acceso *zero-copy* a tus DataFrames en memoria y lectura directa de `.csv`, `.parquet`, `.xlsx` y bases externas (`SQLite`, `PostgreSQL`, `MySQL`).
- **Entornos `.venv` explícitos por proyecto** con `uv`, sin magia oculta ni conflictos globales de dependencias.

---

## Filosofía de diseño y decisiones arquitectónicas

| Principio | Decisión en Runa | Por qué |
| :--- | :--- | :--- |
| **Cero Electron** | **Tauri v2 (Rust)** + WebView nativo | Reduce el instalador de ~350 MiB a **7.6 MiB** y el consumo base de RAM en órdenes de magnitud. |
| **Cero Jupyter / ZeroMQ** | Worker Python propio sobre **Unix Domain Socket (JSON-RPC 2.0)** | Elimina `ipykernel`, `pyzmq`, puertos TCP abiertos y latencia de handshake. Comunicación local directa por socket del kernel POSIX. |
| **Archivos legibles por humanos y Git** | Formato nativo `.py` con cabecera **PEP 723** + marcadores `# %%` | Un documento de Runa es un script Python válido, versionable en Git sin conflictos JSON, pero además importa y exporta `.ipynb` sin fricción. |
| **Sin estado fantasma** | Limpieza estricta de memoria al cambiar carpeta/documento + seguimiento de celdas *Stale* | Evita el bug clásico de notebooks donde variables viejas de otro proyecto siguen viviendo en RAM. |
| **Composición Unix en vez de IA acoplada** | **Terminal integrada PTY real** en lugar de un chatbot LLM embebido | No obliga a gestionar API keys ni proveedores dentro del IDE; el usuario corre su agente CLI favorito (`claude`, `gemini`, `codex`, `aider`) o `git` directo en la carpeta del proyecto con el `.venv` activado. |
| **Separación Editor vs. Documento** | Estadísticas rápidas (`mean/min/max/std`) y consola solo en el editor; la Vista Documento queda limpia para leer o exportar | Mantiene el informe legible sin ruido de depuración. |

---

## Arquitectura a bajo nivel

```mermaid
flowchart LR
    subgraph UI["Frontend — React 19 + TypeScript + WebKit (Tauri WebView)"]
        CM["CodeMirror 6<br/>Python · DuckDB SQL · Markdown"]
        DOC["Vista Documento & Inspector<br/>Tablas · Matplotlib PNG · HTML Sandbox · KaTeX"]
        TERM["TerminalPanel<br/>xterm.js + FitAddon"]
    end

    subgraph RUST["Backend Nativo — Rust (Tauri v2)"]
        CMD["Tauri Commands & Menú Nativo macOS"]
        FMT["format.rs<br/>PEP 723 .py ↔ .ipynb ↔ HTML"]
        SUP["worker.rs — WorkerSupervisor<br/>POSIX Process Group (setpgid)<br/>Métricas ps -g · SIGINT / SIGKILL"]
        PTY["pty.rs — PtyManager<br/>portable-pty ($SHELL -l + .venv)"]
    end

    subgraph PY["Proceso Aislado — Python Worker (uv)"]
        RPC["JSON-RPC 2.0 Server<br/>Unix Domain Socket (/tmp/pyworkbench-*.sock)"]
        EXEC["AST Split + Magic Preprocessor<br/>!pip → uv pip · %magics · Matplotlib Agg"]
        NS["Namespace en RAM<br/>Pandas · Polars · PyArrow · scikit-learn"]
        DUCK["DuckDB In-Memory<br/>Zero-copy DataFrames · CSV/Parquet/XLSX · ATTACH DB"]
        JEDI["Jedi Interpreter<br/>Autocompletado vivo + columnas DF + archivos"]
    end

    UI <-->|"Tauri IPC (invoke / events)"| CMD
    CMD --> FMT
    CMD --> SUP
    TERM <-->|"pty_write / pty-data"| PTY
    SUP <-->|"JSON-RPC 2.0 over UDS"| RPC
    RPC --> EXEC
    RPC --> JEDI
    EXEC <--> NS
    EXEC <--> DUCK
    NS <-->|"Zero-copy Arrow/Pandas"| DUCK
```

### Flujo de una ejecución de celda
1. El usuario presiona `Cmd+Enter` (o `Shift+Enter` para ejecutar y avanzar) en una celda.
2. Si existen celdas anteriores en estado `stale` (editadas pero aún no ejecutadas), Runa las ejecuta en orden antes de la celda actual para evitar `NameError` por dependencias desfasadas.
3. El frontend invoca `run_python` o `run_sql` vía Tauri IPC hacia Rust (`src-tauri/src/lib.rs`).
4. `WorkerSupervisor` (`src-tauri/src/worker.rs`) serializa una petición JSON-RPC 2.0 y la envía por el Unix Domain Socket al worker Python activo.
5. `worker/main.py` ejecuta el código con `stdout`/`stderr` redirigidos a buffers propios (nunca contaminan el canal IPC), captura figuras Matplotlib en PNG base64, detecta salidas ricas (`DataFrame`, `Series`, `_repr_html_`, escalares) y calcula estadísticas numéricas básicas si la salida es tabular.
6. Rust normaliza la respuesta y la devuelve al frontend, que actualiza en simultáneo:
   - La tira de consola y resumen estadístico de la celda en el editor.
   - El bloque correspondiente en **Vista Documento** (con scroll sincronizado) y el **Inspector** (con ordenamiento y paginación real vía `fetch_rows`).
   - El panel de **Variables en RAM** y el esquema vivo para autocompletado SQL.

---

## Cómo funciona cada subsistema

### 4.1 Worker Python + DuckDB sobre Unix Domain Socket
Paquete: [`worker/runa_worker/`](worker/runa_worker/) (entrypoint delgado en [`worker/main.py`](worker/main.py))

- **Protocolo:** Servidor secuencial JSON-RPC 2.0 sobre `AF_UNIX` (`SOCK_STREAM`) con mensajes delimitados por salto de línea (`\n`) en `server.py`. Semántica POSIX de señales: `SIGINT` interrumpe únicamente la celda activa (se ignora en reposo) y `SIGTERM` apaga limpiamente el worker eliminando el archivo `.sock`.
- **Métodos RPC implementados:**
  - `ping`: estado, versión exacta de Python (`sys.version`) y PID.
  - `run_python`: preprocesa magics Jupyter/Colab, parsea el AST (`ast.parse`), separa la última expresión (`ast.Expr`) para evaluarla y devolver su valor igual que un REPL, captura `stdout`/`stderr`, captura múltiples figuras de `matplotlib` (backend `Agg`) y calcula estadísticas numéricas (`count`, `mean`, `min`, `max`, `std`) para DataFrames.
  - `run_sql`: sincroniza los DataFrames del `self.namespace` como vistas en DuckDB (*zero-copy*), ejecuta la consulta SQL (con límite de muestreo configurable en modo `Sample`, o completa en modo `Full`), asigna el resultado a `out_var` en Pandas o Polars y devuelve la vista previa tabular.
  - `fetch_rows`: paginación y ordenamiento en memoria (`sort_by`, `sort_dir`, `offset`, `limit`) sobre cualquier DataFrame sin re-ejecutar la celda.
  - `list_vars`: inspecciona variables vivas en `self.namespace` con tipo, forma (`filas × columnas`), consumo en bytes y nombres de columnas.
  - `complete`: autocompletado contextual en 4 capas:
    1. Columnas de DataFrames dentro de `df["...`, `df[["a", "...`, `df.loc[:, "...`.
    2. Rutas de archivos locales (`.csv`, `.parquet`, `.xlsx`, `.json`, `.duckdb`, etc.) dentro de comillas.
    3. `jedi.Interpreter` enriquecido con tipos/formas reales de `self.namespace`.
    4. Fallback de introspección directa (`dir(obj)` / `namespace`) si Jedi falla.
  - `set_cwd`: actualiza `os.chdir()` del worker para que rutas relativas como `pd.read_csv("datos.csv")` resuelvan siempre en la carpeta del proyecto/archivo abierto.
  - `attach_db` / `detach_db` / `list_connections`: adjunta bases `SQLite`, `PostgreSQL`, `MySQL` o `DuckDB` (con soporte `READ_ONLY`) directamente al motor DuckDB.
  - `reset`: limpia el namespace, cierra figuras Matplotlib, recrea la conexión DuckDB en memoria y ejecuta `gc.collect()`.

### 4.2 Supervisor de procesos en Rust (POSIX Process Groups)
Archivo: [`src-tauri/src/worker.rs`](src-tauri/src/worker.rs)

- **Aislamiento por Process Group:** Al spawnear el worker Python, Rust ejecuta `libc::setpgid(0, 0)` en `pre_exec`. Esto garantiza que tanto `uv` como el intérprete Python y cualquier subproceso hijo (por ejemplo, workers de `joblib` / `scikit-learn` / `PyTorch`) compartan el mismo PGID.
- **Cancelación limpia vs. muerte forzada:**
  - **Detener (`SIGINT`):** envía `kill(-pgid, SIGINT)` para lanzar `KeyboardInterrupt` en Python sin destruir las variables en memoria.
  - **Forzar cierre (`SIGKILL`):** envía `kill(-pgid, SIGKILL)` a todo el árbol de procesos y levanta un worker limpio si un bucle nativo en C/C++ se congeló.
- **Telemetría real de CPU y RAM:** `read_group_metrics(pgid)` consulta `ps -o rss=,%cpu= -g <pgid>` y suma la memoria residente (RSS en MB) y el uso de CPU (%) de **todo el árbol de procesos del entrenamiento**, no solo del proceso padre.
- **Persistencia de `active_cwd`:** el directorio de trabajo activo se conserva y reaplica en `.current_dir()` en cada reinicio o cambio de versión de Python.

### 4.3 Formato de archivos: `.py` (PEP 723), `.ipynb` y HTML
Archivo: [`src-tauri/src/format.rs`](src-tauri/src/format.rs)

- **Formato nativo `.py` (PEP 723):**
  - Las dependencias del documento se guardan en un bloque estándar `# /// script` (`dependencies = [...]`), compatible directamente con `uv run`.
  - Las celdas se delimitan con marcadores estándar:
    - `# %%` (Python)
    - `# %% [markdown]` (Markdown comentado línea por línea)
    - `# %% [sql] out=ventas` (SQL DuckDB con variable de salida opcional)
- **Interoperabilidad `.ipynb`:**
  - **Importación:** lee notebooks Jupyter/Colab estándar, convierte celdas `code` y `markdown`, y detecta celdas con `%%sql` para convertirlas automáticamente en celdas SQL nativas de Runa.
  - **Exportación `.ipynb`:** genera notebooks JSON v4 compatibles con JupyterLab y Google Colab.
- **Exportación HTML:** genera un informe HTML autocontenido con estilos limpios, tablas, gráficos incrustados y matemáticas renderizadas con KaTeX.

### 4.4 Gestión de entornos virtuales (`.venv` con `uv`) y memoria
Archivos: [`src-tauri/src/worker.rs`](src-tauri/src/worker.rs), [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs)

- **Entorno `Base` por defecto:** para documentos nuevos sin carpeta o borradores rápidos, Runa usa su entorno base (`worker/.venv`).
- **Entorno `.venv` explícito por proyecto:**
  - Al abrir una carpeta, Runa detecta automáticamente si ya existe `.venv/` o `venv/`.
  - Si existe un `.venv` listo, lo activa de inmediato.
  - Si existe un `.venv` sin dependencias mínimas del worker (`duckdb`, `pandas`, `matplotlib`, `jedi`), ofrece un **bootstrap en 1 clic** para agregarlas sin recrear tu entorno.
  - Si la carpeta no tiene `.venv`, ofrece crear uno con `uv` eligiendo versión de Python (`3.11`, `3.12`, `3.13`, `3.14`) o seguir en `Base`.
- **Cambio de versión de Python en 1 clic:** desde la barra de estado inferior, ejecuta `uv venv --python <ver> --clear` + `uv sync` y reinicia el worker en la nueva versión.
- **Instalación reactiva de paquetes:** ante un `ModuleNotFoundError`, Runa muestra un botón **`+ Instalar <paquete> y re-ejecutar`** con mapa de alias PyPI integrado (`sklearn → scikit-learn`, `cv2 → opencv-python`, `PIL → pillow`, `yaml → pyyaml`, `bs4 → beautifulsoup4`, etc.).
- **Aislamiento de memoria:** al abrir otra carpeta o cambiar de archivo, Runa resetea el namespace del worker y limpia el estado de variables/conexiones en React para evitar fugas entre proyectos.

### 4.5 Compatibilidad con notebooks de Colab / Jupyter (`!pip`, `%magics`)
Archivo: [`worker/main.py`](worker/main.py)

Antes de pasar el código a `ast.parse()`, el worker reescribe línea por línea (preservando **1:1 los números de línea** para tracebacks exactos y respetando strings multilínea `"""..."""`):

- `!pip install ...` / `!pip3 install ...` / `%pip install ...` → se redirige a `uv pip install --python <sys.executable> ...` (instala en el entorno exacto del worker activo e invalida cachés de `importlib`).
- `!comando` (ej. `!ls`, `!head datos.csv`, `!wget ...`) → se ejecuta en el directorio activo y vuelca `stdout`/`stderr` a la consola de la celda.
- `%pwd` y `%cd <ruta>` → ejecutan sobre el proceso del worker.
- `%matplotlib inline`, `%load_ext`, `%config`, etc. → se ignoran limpiamente como *no-op* sin romper notebooks traídos de Colab.

### 4.6 Editor CodeMirror 6 y autocompletado contextual
Archivo: [`src/components/CodeCellEditor.tsx`](src/components/CodeCellEditor.tsx)

- **Autocierre universal de pares:** `()`, `[]`, `{}`, `''`, `""` y `` `` `` en Python, SQL y Markdown (y envuelve el texto si hay selección activa).
- **Autocompletado multicapa:**
  - **Python:** variables vivas con forma (`DataFrame (400×5)`), atributos vía Jedi, columnas de DataFrames dentro de `df["` / `df[["a", "` / `df.loc[:, "`, nombres de archivos locales dentro de comillas y keywords de Python.
  - **SQL (DuckDB):** esquema vivo de DataFrames/tablas en memoria, funciones y cláusulas propias de DuckDB (`SUMMARIZE`, `DESCRIBE`, `QUALIFY`, `EXCLUDE`, `PIVOT`, `COPY`, `read_csv`, `read_parquet`, `read_xlsx`, `quantile_cont`) y archivos de datos locales dentro de `'...'`.
- **Calidad de vida:** `Tab` acepta autocompletado (e indenta si el menú está cerrado), `Cmd+/` comenta/descomenta, `Cmd+D` multi-cursor, `Cmd+F` buscar y reemplazar dentro de la celda, `Alt+↑/↓` mover líneas, `Shift+Alt+↓` duplicar línea, resaltado de línea activa y de ocurrencias de la selección.

### 4.7 Terminal integrada real (PTY nativo)
Archivos: [`src-tauri/src/pty.rs`](src-tauri/src/pty.rs), [`src/components/TerminalPanel.tsx`](src/components/TerminalPanel.tsx)

- Usa `portable-pty` en Rust con el *login shell* del usuario (`$SHELL -l`), cargando el `PATH` completo del sistema (Homebrew, `uv`, `git`, `claude`, `gemini`, `codex`, `aider`).
- Si el proyecto abierto contiene `.venv/bin` o `venv/bin`, lo antepone automáticamente al `PATH` y exporta `VIRTUAL_ENV`.
- Renderizado con `@xterm/xterm` + `@xterm/addon-fit`, colores truecolor sincronizados con el tema activo de Runa y soporte completo de `SIGWINCH` al redimensionar.
- **Arranque perezoso y persistencia:** no consume ningún proceso hasta abrirla; al ocultarla con `` Ctrl+` `` o el botón `>_`, mantiene viva la sesión en curso.

---

## Interfaz y flujo de trabajo

- **Menú nativo de macOS (`src-tauri/src/lib.rs`):** `Runa`, `Archivo` (`Nuevo`, `Abrir carpeta`, `Abrir archivo`, `Guardar`, `Guardar como`, `Exportar .ipynb`, `Exportar HTML`), `Edición` y `Ver`.
- **Barra superior minimalista:** toggle del panel lateral, logo + nombre del archivo activo a la izquierda; switcher de layout con 3 íconos (`Solo Código` | `Código + Resultado` | `Solo Resultado`) a la derecha.
- **Rail izquierdo y cajón redimensionable:**
  - **Índice de celdas (Outline):** filas compactas de `24px`, jerarquía automática desde `# / ## / ###`, badges `PY`/`SQL`, filtro **`Títulos`**, indicadores de estado por excepción (`error` rojo, `stale` ámbar, `running` pulso) y scroll suave a la celda.
  - **Archivos por tipo:** lista compacta estilo VS Code agrupada en *Datasets* y *Documentos* (orden natural numérico y grupos colapsables).
  - **Variables en RAM:** inspección directa de DataFrames, Series y objetos en memoria.
  - **Conexiones DB:** gestión visual de conexiones `ATTACH` de DuckDB.
  - **Terminal integrada (`>_`):** panel inferior redimensionable.
  - **Librerías (`uv`):** listado e instalación de paquetes PyPI.
  - **Configuración:** 10 temas clásicos (**Runa Oscuro**, **Midnight**, **Dracula**, **Tokyo Night**, **Nord**, **Monokai**, **Gruvbox Dark**, **Catppuccin Mocha**, **Solarized Dark**, **Claro**), fuente/tamaño del editor, números de línea, ajuste de línea, límite de muestreo y formato SQL (`pandas` / `polars`).
- **Panel derecho dual:**
  - **Vista Documento:** documento vivo completo con Markdown GFM, LaTeX (`KaTeX`), tablas con scroll vertical/horizontal y selector de filas (`10 / 20 / 30`), múltiples gráficos Matplotlib con Lightbox de zoom y salidas `_repr_html_` en iframe sandboxed autoajustable (`AutoHeightHtmlFrame`).
  - **Inspector:** modo enfocado con pin desacoplado, ordenamiento por columna, paginación real y pestaña de esquema/nulos.
- **Barra de estado inferior (`26px`):** `⚡ Run Stale` / `● Sincronizado` / `■ Detener (SIGINT)` `|` `Sample 5k` / `Full` a la izquierda; monitor en vivo `RAM · CPU` (con popover de historial/pico, `Liberar RAM` y `SIGKILL`) `|` `Python 3.x · .venv` `|` `↻ Reiniciar` a la derecha.

---

## Atajos de teclado

| Atajo | Acción |
| :--- | :--- |
| `Cmd + Enter` | Ejecutar celda actual |
| `Shift + Enter` | Ejecutar celda actual y avanzar a la siguiente |
| `Cmd + N` | Nuevo documento |
| `Cmd + O` | Abrir archivo (`.py` / `.ipynb`) |
| `Cmd + Shift + O` | Abrir carpeta de proyecto |
| `Cmd + S` / `Cmd + Shift + S` | Guardar / Guardar como |
| `Cmd + B` | Mostrar / ocultar barra lateral |
| `` Ctrl + ` `` | Mostrar / ocultar terminal integrada |
| `Ctrl + Space` | Forzar autocompletado |
| `Tab` | Aceptar autocompletado (o indentar si está cerrado) |
| `Cmd + /` | Comentar / descomentar línea o bloque |
| `Cmd + D` | Seleccionar siguiente ocurrencia (multi-cursor) |
| `Cmd + F` | Buscar y reemplazar dentro de la celda |
| `Alt + ↑` / `Alt + ↓` | Mover línea arriba / abajo |
| `Shift + Alt + ↓` | Duplicar línea |

---

## Comparativa técnica

| Capacidad | **Runa** | JupyterLab | VS Code + Jupyter | RunJS |
| :--- | :---: | :---: | :---: | :---: |
| Tamaño instalador | **~7.6 MiB** | Navegador + servidor Python | ~350–450 MiB (Electron) | ~120 MiB (Electron) |
| Arranque en frío | **< 1s** | 3–8s | 2–5s | ~1.5s |
| Formato nativo Git-friendly | **Sí (`.py` PEP 723)** | No (`.ipynb` JSON) | `.ipynb` / `# %%` | `.js` / `.ts` |
| Compatible `.ipynb` (import/export) | **Sí** | Sí | Sí | No |
| DuckDB SQL zero-copy nativo | **Sí** | Vía extensión/código | Vía extensión/código | No |
| Vista Documento viva + código lado a lado | **Sí** | No | No | Sí (solo salida JS) |
| Gestión `.venv` + cambio Python en 1 clic | **Sí (`uv`)** | Manual | Parcial | N/A |
| Monitor CPU/RAM por árbol de proceso | **Sí (`PGID`)** | Extensión | No | No |
| Terminal PTY integrada con `.venv` | **Sí** | Sí (web) | Sí | No |

---

## Estructura del repositorio

```text
python-ide/
├── index.html                           # Punto de entrada HTML (Vite)
├── package.json                         # Dependencias frontend + scripts (dev, build, test, check)
├── pnpm-lock.yaml                       # Lockfile frontend
├── public/
│   └── runa-logo.png                    # Ícono de marca Runa (Split Flow)
├── src/
│   ├── main.tsx                         # Bootstrap React
│   ├── App.tsx                          # Orquestador principal de estado, ejecución y layout
│   ├── types.ts                         # Contratos TypeScript (1:1 con Rust y Python worker)
│   ├── styles.css                       # Punto de entrada CSS (4 capas en orden de cascada)
│   ├── styles/
│   │   ├── tokens.css                   # Variables :root y resets base
│   │   ├── layout.css                   # TopBar, StatusBar, IconRail, Drawer, Split Panes
│   │   ├── components.css               # Celdas, tablas, Inspector, DocumentPreview, Terminal, CM6
│   │   └── themes.css                   # 10 temas clásicos (data-theme)
│   ├── lib/                             # Lógica pura testeada con Vitest
│   │   ├── outline.ts                   # Construcción jerárquica del índice de celdas
│   │   ├── pypi.ts                      # Alias PyPI y extracción de ModuleNotFoundError
│   │   ├── files.ts                     # Ordenamiento natural y agrupación de archivos
│   │   ├── cells.ts                     # Hash/stale de celdas, formateo de bytes e imágenes
│   │   ├── settings.ts                  # Persistencia segura en localStorage
│   │   ├── exportHtml.ts                # Generador de informe HTML standalone
│   │   └── __tests__/                   # 6 suites Vitest (52 tests unitarios y de casos borde)
│   ├── hooks/                           # Hooks de dominio React
│   │   ├── useWorkerLifecycle.ts        # Arranque, polling de métricas CPU/RAM, .venv y Python
│   │   ├── useDocumentIO.ts             # Abrir/guardar .py/.ipynb, carpetas y exportación HTML
│   │   └── useResizablePanes.ts         # Resize interactivo de drawer, split y terminal
│   └── components/
│       ├── TopBar.tsx                   # Barra superior minimalista con switcher de íconos
│       ├── StatusBar.tsx                # Barra inferior (Run Stale, Sample, Monitor, Python, Reiniciar)
│       ├── IconRail.tsx                 # Rail vertical izquierdo
│       ├── WelcomeScreen.tsx            # Pantalla de bienvenida sin mocks
│       ├── CellsColumn.tsx              # Columna de celdas editables + consola + resumen numérico
│       ├── DocumentPreviewPane.tsx      # Vista Documento viva con scroll sincronizado
│       ├── InspectorPane.tsx            # Inspector enfocado (pin, ordenamiento, paginación, esquema)
│       ├── CodeCellEditor.tsx           # Editor CodeMirror 6 (autocompletado, pares, keymaps)
│       ├── MarkdownView.tsx             # Renderer Markdown GFM + KaTeX + DOMPurify
│       ├── AutoHeightHtmlFrame.tsx      # Iframe sandboxed con ResizeObserver para _repr_html_
│       ├── TerminalPanel.tsx            # Terminal xterm.js conectada al PTY de Rust
│       ├── EnvSetupModal.tsx            # Modal de creación/bootstrap de .venv
│       ├── LightboxModal.tsx            # Zoom modal de gráficos Matplotlib
│       └── drawers/                     # 6 cajones laterales (Files, Outline, Vars, Connections, Packages, Settings)
├── src-tauri/
│   ├── Cargo.toml                       # Dependencias Rust (tauri 2, tokio, libc, portable-pty)
│   ├── Cargo.lock                       # Lockfile Rust
│   ├── tauri.conf.json                  # Configuración de ventana, bundler macOS (.app/.dmg) e íconos
│   ├── icons/                           # Íconos macOS HIG (.icns y PNGs transparentes)
│   └── src/
│       ├── main.rs                      # Entrypoint binario
│       ├── lib.rs                       # AppState, registro de comandos Tauri y bootstrap
│       ├── worker.rs                    # Supervisor POSIX PGID, UDS RPC, uv venv y métricas ps
│       ├── format.rs                    # Parser/serializer PEP 723 .py e import/export .ipynb
│       ├── normalize.rs                 # Normalizador de respuestas JSON-RPC → contrato plano frontend
│       ├── menu.rs                      # Menú nativo macOS y evento menu-action
│       ├── env.rs                       # Resolución de uv, .venv, worker_dir y orden natural Unicode
│       └── pty.rs                       # Gestor de pseudo-terminal nativo (portable-pty)
└── worker/
    ├── pyproject.toml                   # Dependencias base del worker + dev (pytest)
    ├── uv.lock                          # Lockfile reproducible del worker
    ├── main.py                          # Entrypoint CLI delgado (--socket)
    ├── runa_worker/                     # Paquete modular del worker
    │   ├── engine.py                    # WorkerEngine (AST, ejecución Python, fetch_rows, dispatch RPC)
    │   ├── magics.py                    # Preprocesador !pip → uv pip, !cmd y %magics
    │   ├── serializer.py                # Serialización tabular estricta, stats numéricas y Matplotlib PNG
    │   ├── sql_engine.py                # DuckDB in-memory zero-copy y ATTACH DB
    │   ├── completion.py                # Autocompletado 4 capas (DF cols, archivos, Jedi, fallback)
    │   └── server.py                    # Servidor Unix Domain Socket JSON-RPC 2.0 + SIGINT/SIGTERM
    └── tests/                           # 6 suites Pytest (73 tests unitarios, edge cases y E2E UDS)
```

---

## Desarrollo local, pruebas y compilación

### Requisitos previos (macOS / Apple Silicon)
- **Rust** (`rustup`, `rustc >= 1.80`, `cargo`) + Xcode Command Line Tools (`sudo xcodebuild -license accept`)
- **Node.js** (`>= 20`) y **pnpm** (`>= 9`)
- **uv** (`curl -LsSf https://astral.sh/uv/install.sh | sh`)

### 1. Instalar dependencias
```bash
# Dependencias frontend
pnpm install

# Entorno base del worker Python (incluye pytest)
uv sync --project worker
```

### 2. Ejecutar en modo desarrollo (hot reload)
```bash
pnpm tauri dev
```

### 3. Suite completa de validación (`165 tests`)
```bash
# Comando único: corre Vitest (52) + tsc/vite build + Cargo test (40) + Pytest (73)
pnpm check

# O por separado:
pnpm test                                                          # 52 tests Vitest (src/lib/)
pnpm build                                                         # tsc + vite build
pnpm test:rust                                                     # 40 tests Cargo (src-tauri/)
pnpm test:worker                                                   # 73 tests Pytest (worker/ + E2E UDS)
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

### 4. Compilar aplicación nativa para macOS (`.app` y `.dmg`)
```bash
pnpm tauri build
```
Los artefactos se generan en:
- `src-tauri/target/release/bundle/macos/Runa.app`
- `src-tauri/target/release/bundle/dmg/Runa_0.1.0_aarch64.dmg`

---

## Roadmap

- [ ] **Empaquetado autónomo de `uv` (`externalBin` sidecar):** distribuir el `.dmg` / `.AppImage` sin requerir que el usuario tenga `uv` preinstalado.
- [ ] **Firma y notarización macOS (Apple Developer ID):** instalación directa sin advertencias de Gatekeeper.
- [ ] **Soporte multiplataforma completo:** builds nativos para Linux (`.AppImage` / `.deb`) y Windows (`.msi` / Named Pipes en lugar de UDS).
- [ ] **Persistencia segura de credenciales DB:** almacenamiento de contraseñas de PostgreSQL/MySQL en macOS Keychain / Secret Service.
- [ ] **Auto-reload de archivos modificados externamente:** detectar cambios en el `.py` abierto cuando un agente CLI (Claude Code / Gemini CLI) lo edita desde la terminal integrada.

---

<div align="center">
  <sub>Hecho con respeto por el hardware, el bajo nivel y el tiempo de quienes trabajan con datos.</sub>
</div>
