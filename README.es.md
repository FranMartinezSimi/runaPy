<div align="center">
  <img src="./public/runa-logo.png" alt="Runa" width="84" height="84" />
  <h1>Runa</h1>
  <p><a href="./README.md">English</a> · <strong>Español</strong></p>
  <p><strong>Escribe código. Lee respuestas al instante.</strong></p>
  <p>
    Workbench de escritorio <em>local-first</em>, ultraliviano y de arranque sub-segundo para
    <strong>Python</strong>, <strong>SQL (DuckDB)</strong> y <strong>Markdown + LaTeX</strong>,
    construido con <strong>Tauri v2 (Rust)</strong>, <strong>React / CodeMirror 6</strong> y
    un <strong>worker Python aislado gestionado con <code>uv</code></strong>.
  </p>
  <p>
    <a href="https://github.com/FranMartinezSimi/runaPy/actions/workflows/ci.yml"><img src="https://github.com/FranMartinezSimi/runaPy/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
    <a href="https://github.com/FranMartinezSimi/runaPy/releases"><img src="https://img.shields.io/github/v/release/FranMartinezSimi/runaPy?include_prereleases&style=flat-square&label=Release&color=3b82f6" alt="Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/Licencia-GPLv3-blue?style=flat-square&logo=gnu&logoColor=white" alt="Licencia: GPL-3.0" /></a>
    <img src="https://img.shields.io/badge/Tests-233%20en%20verde-10b981?style=flat-square" alt="233 tests en verde" />
    <img src="https://img.shields.io/badge/macOS-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS (Firmado y Notarizado)" />
    <img src="https://img.shields.io/badge/Windows-0078D6?style=flat-square&logo=windows11&logoColor=white" alt="Windows x64" />
    <img src="https://img.shields.io/badge/Linux-FCC624?style=flat-square&logo=linux&logoColor=black" alt="Linux x64" />
  </p>
  <p>
    <img src="https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white" alt="Rust" />
    <img src="https://img.shields.io/badge/Tauri-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri" />
    <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
    <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Python-3670A0?style=for-the-badge&logo=python&logoColor=ffdd54" alt="Python" />
    <img src="https://img.shields.io/badge/DuckDB-FFF000?style=for-the-badge&logo=duckdb&logoColor=black" alt="DuckDB" />
    <img src="https://img.shields.io/badge/uv-DE5FE9?style=for-the-badge&logo=uv&logoColor=white" alt="uv" />
    <img src="https://img.shields.io/badge/Ruff-D7FF64?style=for-the-badge&logo=ruff&logoColor=black" alt="Ruff" />
    <img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite" />
  </p>
  <p>
    <code>Instaladores de 3.8–7.9 MiB</code> · <code>Sin Electron</code> · <code>Sin Jupyter / ZeroMQ</code> · <code>EN / ES</code> · <code>100% Local</code>
  </p>
  <br />
  <img src="./docs/screenshots/workbench-terminal.png" alt="Runa Workbench — Python, SQL DuckDB, Vista Documento en vivo y Terminal PTY integrada" width="960" />
</div>

<details>
  <summary><strong>Ver más capturas (Paquetes uv, Configuración y CLI local, RAM en vivo, Ruff y SQL DuckDB)</strong></summary>
  <br />
  <table>
    <tr>
      <td width="50%" align="center">
        <img src="./docs/screenshots/packages-uv.png" alt="Gestor de paquetes uv PyPI" /><br />
        <sub><strong>Catálogo curado de Data Science (<code>uv · PyPI</code>)</strong></sub>
      </td>
      <td width="50%" align="center">
        <img src="./docs/screenshots/settings-cli.png" alt="Configuración, Temas, Ruff Estricto y CLI Local" /><br />
        <sub><strong>Configuración, Temas, Ruff estricto y CLI de IA local</strong></sub>
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <img src="./docs/screenshots/welcome-memory.png" alt="Pantalla inicial y variables vivas en RAM" /><br />
        <sub><strong>Inicio limpio y variables vivas en RAM</strong></sub>
      </td>
      <td width="50%" align="center">
        <img src="./docs/screenshots/ruff-diagnostics.png" alt="Diagnósticos Ruff en vivo y consola inline" /><br />
        <sub><strong>Ruff consciente del cuaderno y consola de errores inline</strong></sub>
      </td>
    </tr>
    <tr>
      <td colspan="2" align="center">
        <img src="./docs/screenshots/sql-duckdb-cell.png" alt="Celda SQL DuckDB zero-copy" width="680" /><br />
        <sub><strong>Celda SQL DuckDB consultando <code>datasets/</code> directamente</strong></sub>
      </td>
    </tr>
  </table>
</details>

---

## Tabla de contenidos

1. [¿Qué es Runa y por qué existe?](#qué-es-runa-y-por-qué-existe)
2. [Filosofía de diseño y decisiones arquitectónicas](#filosofía-de-diseño-y-decisiones-arquitectónicas)
3. [Arquitectura a bajo nivel](#arquitectura-a-bajo-nivel)
4. [Por dentro del motor propio de notebooks (sin Jupyter ni ZeroMQ)](#por-dentro-del-motor-propio-de-notebooks-sin-jupyter-ni-zeromq)
5. [Cómo funciona cada subsistema](#cómo-funciona-cada-subsistema)
   - [5.1 Worker Python + DuckDB sobre Unix Domain Socket](#51-worker-python--duckdb-sobre-unix-domain-socket)
   - [5.2 Supervisor de procesos en Rust (POSIX Process Groups)](#52-supervisor-de-procesos-en-rust-posix-process-groups)
   - [5.3 Formato de archivos: `.py` (PEP 723), `.ipynb` y HTML](#53-formato-de-archivos-py-pep-723-ipynb-y-html)
   - [5.4 Gestión de entornos virtuales (`.venv` con `uv`) y memoria](#54-gestión-de-entornos-virtuales-venv-con-uv-y-memoria)
   - [5.5 Compatibilidad con notebooks de Colab / Jupyter (`!pip`, `%magics`)](#55-compatibilidad-con-notebooks-de-colab--jupyter-pip-magics)
   - [5.6 Editor CodeMirror 6, Ruff en vivo, Hover Jedi y Path Helper](#56-editor-codemirror-6-ruff-en-vivo-hover-jedi-y-path-helper)
   - [5.7 Sugerencias bajo demanda con tu CLI de IA local](#57-sugerencias-bajo-demanda-con-tu-cli-de-ia-local)
   - [5.8 Terminal integrada real (PTY nativo)](#58-terminal-integrada-real-pty-nativo)
6. [Interfaz y flujo de trabajo](#interfaz-y-flujo-de-trabajo)
7. [Atajos de teclado](#atajos-de-teclado)
8. [Comparativa técnica](#comparativa-técnica)
9. [Desarrollo local, pruebas y compilación](#desarrollo-local-pruebas-y-compilación)
10. [Roadmap](#roadmap)

---

## ¿Qué es Runa y por qué existe?

**Runa** nace de una frustración cotidiana en Ciencia de Datos, docencia y desarrollo diario:

- Levantar **JupyterLab** o **VS Code + extensión de Jupyter + Anaconda** solo para abrir un CSV, probar una consulta SQL o correr un notebook de clase implica cientos de megabytes de RAM en reposo, segundos de arranque, kernels ZeroMQ colgados y archivos `.ipynb` en JSON imposibles de revisar en `git diff`.
- Herramientas modernas como **RunJS** demostraron que un flujo **código a la izquierda + resultado vivo a la derecha** es mucho más rápido para iterar, pero no existía un equivalente nativo, liviano y serio enfocado en **Python + SQL analítico (DuckDB) + narrativa Markdown/LaTeX**.

**Runa resuelve exactamente eso:**
- Un binario nativo de **~13.6 MiB** (instalador `.dmg` de **7.0 MiB** en Apple Silicon) que usa el WebView del sistema operativo (WebKit en macOS / WebKitGTK en Linux) en lugar de empaquetar Chromium.
- Un **documento vivo** a la derecha (informe completo de arriba a abajo con tablas, gráficos, HTML interactivo y ecuaciones LaTeX) junto a un **editor de celdas numeradas** a la izquierda.
- **DuckDB embebido** con acceso *zero-copy* a tus DataFrames en memoria y lectura directa de `.csv`, `.parquet`, `.xlsx` y bases externas (`SQLite`, `PostgreSQL`, `MySQL`).
- **Entornos `.venv` explícitos por proyecto** con `uv`, sin magia oculta ni conflictos globales de dependencias.

---

## Filosofía de diseño y decisiones arquitectónicas

| Principio | Decisión en Runa | Por qué |
| :--- | :--- | :--- |
| **Cero Electron** | **Tauri v2 (Rust)** + WebView nativo | Reduce el instalador de ~350 MiB a **7.0 MiB** y el consumo base de RAM en órdenes de magnitud. |
| **Cero Jupyter / ZeroMQ** | Worker Python propio sobre **Unix Domain Socket (JSON-RPC 2.0)** | Elimina `ipykernel`, `pyzmq`, puertos TCP abiertos y latencia de handshake. Comunicación local directa por socket del kernel POSIX. |
| **Archivos legibles por humanos y Git** | Formato nativo `.py` con cabecera **PEP 723** + marcadores `# %%` | Un documento de Runa es un script Python válido, versionable en Git sin conflictos JSON, pero además importa y exporta `.ipynb` sin fricción. |
| **Sin estado fantasma** | Limpieza estricta de memoria al cambiar carpeta + pestañas compartiendo el mismo worker dentro del proyecto | Evita el bug clásico de notebooks donde variables viejas de otro proyecto siguen viviendo en RAM, manteniendo cambios de pestaña en `0 ms`. |
| **Composición Unix en vez de IA acoplada** | **Terminal PTY real** + **sugerencia bajo demanda (`Alt+\` / `Cmd+K`)** delegada al CLI local del usuario | Cero API keys, cero modelos embebidos y cero sidebars de chat: para agentes completos abres tu CLI en la terminal (`claude`, `codex`, `opencode`, `agy`, `gemini`); dentro de la celda pides sugerencias puntuales en texto fantasma con el esquema real de tu RAM. |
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
        AICLI["ai_cli.rs — AiCliManager<br/>CLIs locales en sandbox /tmp (stdin → stdout)"]
    end

    subgraph PY["Proceso Aislado — Python Worker (uv)"]
        RPC["JSON-RPC 2.0 Server<br/>Unix Domain Socket (/tmp/pyworkbench-*.sock)"]
        EXEC["AST Split + Magic Preprocessor<br/>!pip → uv pip · %magics · Matplotlib Agg"]
        NS["Namespace en RAM<br/>Pandas · Polars · PyArrow · scikit-learn"]
        DUCK["DuckDB In-Memory<br/>Zero-copy DataFrames · CSV/Parquet/XLSX · ATTACH DB"]
        JEDI["Jedi + Ruff<br/>Autocompletado · Linter en vivo · Hover · ai_context"]
    end

    UI <-->|"Tauri IPC (invoke / events)"| CMD
    CMD --> FMT
    CMD --> SUP
    CMD --> AICLI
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

## Por dentro del motor propio de notebooks (sin Jupyter ni ZeroMQ)

Los entornos clásicos de notebooks cargan un servidor web pesado (`jupyter-server`), un kernel IPython (`ipykernel`) y 5 sockets TCP/ZeroMQ multiplexados (`shell`, `iopub`, `stdin`, `control`, `hb`). **Runa reemplaza toda esa pila por un motor Python propio de ~380 líneas supervisado directamente por Rust sobre un único Unix Domain Socket POSIX.**

### 1. Ciclo completo de ejecución (cascada Stale + AST Split + DuckDB Zero-Copy)

Cuando ejecutas la celda `[04]` después de editar la celda `[02]`, Runa detecta por hash de contenido/modo qué celdas anteriores quedaron desactualizadas (`stale`) y las ejecuta automáticamente en orden para evitar errores silenciosos de estado en memoria:

```mermaid
sequenceDiagram
    actor Usuario
    participant UI as "Frontend React + CodeMirror 6"
    participant Rust as "Rust WorkerSupervisor (Tauri IPC)"
    participant UDS as "Unix Domain Socket (/tmp/*.sock)"
    participant Py as "Python WorkerEngine (AST + RAM)"
    participant Duck as "DuckDB In-Memory"

    Usuario->>UI: Presiona Shift+Enter en Celda [04]
    UI->>UI: Calcula hashes -> detecta Celda [02] Stale
    UI->>Rust: invoke("run_python", Celda [02])
    Rust->>UDS: Petición JSON-RPC 2.0 (delimitada por \n)
    UDS->>Py: Dispatch run_python()
    Py->>Py: 1. Reescribe !pip / %magics (preserva líneas 1:1)
    Py->>Py: 2. ast.parse() -> separa cuerpo + última ast.Expr
    Py->>Py: 3. exec(cuerpo) + eval(last_expr) en namespace vivo
    Py->>Py: 4. Captura stdout/stderr, figuras Matplotlib PNG y stats
    Py-->>UDS: Respuesta JSON estricta (NaN/Inf saneados)
    UDS-->>Rust: Lee respuesta y aplica normalize_cell_result()
    Rust-->>UI: Actualiza Celda [02] fresh + Vista Documento

    UI->>Rust: invoke("run_sql", Celda [04], out_var="top_churn")
    Rust->>UDS: JSON-RPC 2.0 run_sql
    UDS->>Py: Registra DataFrames en RAM como vistas DuckDB
    Py->>Duck: Ejecuta SQL (zero-copy sobre Arrow/Pandas)
    Duck-->>Py: Asigna resultado en namespace["top_churn"]
    Py-->>Rust: Preview tabular + columnas/dtypes/%nulos + stats
    Rust-->>UI: Renderiza Vista Documento, Inspector y Variables RAM
```

### 2. Por qué un único socket JSON-RPC + POSIX Process Groups superan a ZeroMQ

En lugar de depender de sockets *heartbeat* para adivinar si un entrenamiento se colgó, Rust coloca al worker Python en su propio **POSIX Process Group (`setpgid(0, 0)`)**:

```mermaid
flowchart TD
    RUST["Rust WorkerSupervisor"] -->|"Spawnea con setpgid(0, 0)"| PGID_TREE
    subgraph PGID_TREE["Árbol de Procesos Aislado (mismo PGID)"]
        PY["Python WorkerEngine (UDS JSON-RPC 2.0)"]
        SUB1["Hijos scikit-learn / joblib"]
        SUB2["Hilos nativos XGBoost / PyTorch"]
        PY --> SUB1
        PY --> SUB2
    end

    RUST -->|"Detener -> kill(-pgid, SIGINT)"| INT["Python lanza KeyboardInterrupt<br/>La RAM y los DataFrames sobreviven"]
    RUST -->|"Forzar cierre -> kill(-pgid, SIGKILL)"| KILL["Mata todo el árbol C/C++ congelado<br/>Levanta un worker limpio"]
    RUST -->|"Cada 1s/3.5s -> ps -o rss,%cpu -g pgid"| METRICS["RAM (MB) y CPU (%) agregados<br/>de todo el entrenamiento"]
```

- **Cero puertos TCP abiertos:** todo circula por un socket Unix local privado (`/tmp/pyworkbench-<uuid>.sock`), que se elimina automáticamente al recibir `SIGTERM`.
- **Sin corrupción de protocolo por `stdout`:** como el IPC no comparte `stdout`/`stderr`, ningún `print()`, warning de librerías C ni barra `tqdm` puede romper el canal.
- **Interrupción sin amnesia:** presionar **Detener (`SIGINT`)** frena una celda colgada con `KeyboardInterrupt` sin borrar tu DataFrame de 2 GB que ya estaba en memoria.

### 3. Compatibilidad bidireccional con Jupyter y Colab sin correr Jupyter

Aunque Runa no instala ni ejecuta `ipykernel`, puedes abrir notebooks `.ipynb` de JupyterLab o Google Colab, correr sus `!pip`, `%magics` y `%%sql` de forma nativa, y volver a exportar cuando quieras:

```mermaid
flowchart LR
    IPYNB["Jupyter / Colab (.ipynb JSON)"] -->|"format.rs import_ipynb()<br/>Convierte %%sql -> celdas SQL nativas"| DOC["Modelo de Celdas en Memoria<br/>(PY · SQL · MD)"]
    PYFILE["Script Git-Friendly (.py)<br/>Cabecera PEP 723 + marcadores # %%"] <-->|"parse_document() / serialize_document()"| DOC
    DOC -->|"format.rs export_ipynb()"| IPYNB_OUT["Estándar .ipynb v4"]
    DOC -->|"exportHtml.ts"| HTML["Informe HTML autocontenido<br/>(Tablas + PNGs + KaTeX)"]
    DOC -->|"magics.py rewriter 1:1"| UV["!pip -> uv pip --python active_venv<br/>%cd / %pwd -> cwd del worker<br/>%matplotlib inline -> no-op"]
```

---

## Cómo funciona cada subsistema

### 5.1 Worker Python + DuckDB sobre Unix Domain Socket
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
    2. Rutas navegables relativas y absolutas (`../`, `./`, subdirectorios con tamaño) dentro de comillas en Python y SQL.
    3. `jedi.Interpreter` enriquecido con tipos/formas reales de `self.namespace`.
    4. Fallback de introspección directa (`dir(obj)` / `namespace`) si Jedi falla.
  - `lint` / `format_python`: diagnóstico en vivo con **Ruff** (con fallback a `ast.parse`) consciente del cuaderno — ignora falsos positivos por celda (`F401`, `W292`, `B018`, `E402`), cruza `F821` contra el `namespace` en RAM y los símbolos definidos en celdas anteriores, soporta modo estricto configurable (`E,F,W,B,SIM,UP`) y formateo con `Shift+Alt+F`.
  - `hover`: documentación emergente estilo VS Code usando Jedi (firmas y docstrings) + inspección en vivo de DataFrames en RAM (forma y columnas).
  - `ai_context`: resumen compacto y privado (≤8 KB, **solo esquemas/dtypes y último traceback, 0 filas de datos**) para alimentar sugerencias bajo demanda sin penalizar RAM.
  - `set_cwd`: actualiza `os.chdir()`, mantiene `sys.path[0]` apuntando a la carpeta activa e invalida cachés de `importlib` para importar módulos locales (`from config import ...`) en caliente.
  - `attach_db` / `detach_db` / `list_connections`: adjunta bases `SQLite`, `PostgreSQL`, `MySQL` o `DuckDB` (con soporte `READ_ONLY`) directamente al motor DuckDB.
  - `reset`: limpia el namespace, cierra figuras Matplotlib, recrea la conexión DuckDB en memoria y ejecuta `gc.collect()`.

### 5.2 Supervisor de procesos en Rust (POSIX Process Groups)
Archivo: [`src-tauri/src/worker.rs`](src-tauri/src/worker.rs)

- **Aislamiento por Process Group:** Al spawnear el worker Python, Rust ejecuta `libc::setpgid(0, 0)` en `pre_exec`. Esto garantiza que tanto `uv` como el intérprete Python y cualquier subproceso hijo (por ejemplo, workers de `joblib` / `scikit-learn` / `PyTorch`) compartan el mismo PGID.
- **Cancelación limpia vs. muerte forzada:**
  - **Detener (`SIGINT`):** envía `kill(-pgid, SIGINT)` para lanzar `KeyboardInterrupt` en Python sin destruir las variables en memoria.
  - **Forzar cierre (`SIGKILL`):** envía `kill(-pgid, SIGKILL)` a todo el árbol de procesos y levanta un worker limpio si un bucle nativo en C/C++ se congeló.
- **Telemetría real de CPU y RAM:** `read_group_metrics(pgid)` consulta `ps -o rss=,%cpu= -g <pgid>` y suma la memoria residente (RSS en MB) y el uso de CPU (%) de **todo el árbol de procesos del entrenamiento**, no solo del proceso padre.
- **Persistencia de `active_cwd`:** el directorio de trabajo activo se conserva y reaplica en `.current_dir()` en cada reinicio o cambio de versión de Python.

### 5.3 Formato de archivos: `.py` (PEP 723), `.ipynb` y HTML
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

### 5.4 Gestión de entornos virtuales (`.venv` con `uv`) y memoria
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

### 5.5 Compatibilidad con notebooks de Colab / Jupyter (`!pip`, `%magics`)
Archivo: [`worker/runa_worker/magics.py`](worker/runa_worker/magics.py)

Antes de pasar el código a `ast.parse()`, el worker reescribe línea por línea (preservando **1:1 los números de línea** para tracebacks exactos y respetando strings multilínea `"""..."""`):

- `!pip install ...` / `!pip3 install ...` / `%pip install ...` → se redirige a `uv pip install --python <sys.executable> ...` (instala en el entorno exacto del worker activo e invalida cachés de `importlib`).
- `!comando` (ej. `!ls`, `!head datos.csv`, `!wget ...`) → se ejecuta en el directorio activo y vuelca `stdout`/`stderr` a la consola de la celda.
- `%pwd` y `%cd <ruta>` → ejecutan sobre el proceso del worker.
- `%matplotlib inline`, `%load_ext`, `%config`, etc. → se ignoran limpiamente como *no-op* sin romper notebooks traídos de Colab.

### 5.6 Editor CodeMirror 6, Ruff en vivo, Hover Jedi y Path Helper
Archivos: [`src/components/CodeCellEditor.tsx`](src/components/CodeCellEditor.tsx), [`worker/runa_worker/lint.py`](worker/runa_worker/lint.py), [`worker/runa_worker/hover.py`](worker/runa_worker/hover.py)

- **Autocierre universal de pares:** `()`, `[]`, `{}`, `''`, `""` y `` `` `` en Python, SQL y Markdown (y envuelve el texto si hay selección activa).
- **Ruff en vivo (notebook-aware) + modo estricto:** marca errores de sintaxis y nombres no definidos en tiempo real en el gutter sin generar falsos positivos de celdas aisladas (`F401`, `W292`, `B018`, `E402`), reconociendo variables ya vivas en RAM y símbolos declarados en celdas anteriores (`pythonSymbols.ts`). Incluye checkbox opcional de **Sintaxis estricta** (`E,F,W,B,SIM,UP`) y formateo instantáneo con `Shift+Alt+F`.
- **Hover estilo VS Code:** al posar el cursor sobre funciones, clases o DataFrames, muestra firma, docstring y esquema vivo en RAM.
- **Path Helper de 3 capas:** completado navegable de rutas (`../`, `./`) dentro de comillas, botón `📎` en cada celda para insertar rutas relativas y **arrastrar y soltar nativo desde Finder** directamente al editor.
- **Autocompletado multicapa:**
  - **Python:** variables vivas con forma (`DataFrame (400×5)`), atributos vía Jedi, columnas de DataFrames dentro de `df["` / `df[["a", "` / `df.loc[:, "`, rutas navegables dentro de comillas y keywords de Python.
  - **SQL (DuckDB):** esquema vivo de DataFrames/tablas en memoria, funciones y cláusulas propias de DuckDB (`SUMMARIZE`, `DESCRIBE`, `QUALIFY`, `EXCLUDE`, `PIVOT`, `COPY`, `read_csv`, `read_parquet`, `read_xlsx`, `quantile_cont`) y rutas navegables dentro de `'...'`.
- **Calidad de vida:** `Tab` acepta autocompletado (o ghost-text, o indenta), `Cmd+/` comenta/descomenta, `Cmd+D` multi-cursor, `Cmd+F` buscar y reemplazar dentro de la celda, `Alt+↑/↓` mover líneas, `Shift+Alt+↓` duplicar línea, resaltado de línea activa y de ocurrencias de la selección.

### 5.7 Sugerencias bajo demanda con tu CLI de IA local
Archivos: [`src-tauri/src/ai_cli/`](src-tauri/src/ai_cli/), [`src/lib/ghostText.ts`](src/lib/ghostText.ts), [`worker/runa_worker/ai_context.py`](worker/runa_worker/ai_context.py)

Diseñado bajo filosofía Unix sin añadir chats invasivos ni API keys dentro de Runa:
- **100% bajo demanda:** cero peticiones en segundo plano al escribir. Se invoca solo con **`Alt + \`** (completado silencioso en el cursor) o **`Cmd + K` / botón `✦`** (cajita efímera de 1 línea anclada a la línea actual; 1 disparo, sin historial de chat).
- **Text shadowing (CodeMirror 6):** texto fantasma inline o multilínea con `Tab` para aceptar en una sola transacción atómica (`Cmd+Z` revierte todo), `Cmd+→` para aceptar palabra por palabra, *type-through* inteligente y `Esc` (o mover el cursor) para cancelar al instante matando el grupo de procesos (`kill -pgid`). El popup determinista de Jedi/DuckDB siempre tiene prioridad sobre el ghost-text.
- **Agnóstico al proveedor CLI:** autodetecta `claude`, `codex`, `opencode`, `agy`, `gemini` y `ollama` en tu `PATH` (resolviendo login shell para bundles `.app`), más opción **Personalizado** (`stdin → stdout`) y botón **"Probar CLI"** en Configuración.
- **Privacidad y aislamiento:** cada invocación corre en un directorio temporal vacío `/tmp/runa-ai-*` (`0700`), sin herramientas de escritura ni persistencia de sesión, recibiendo únicamente esquemas/dtypes en RAM y celdas previas (**0 filas de datos**).

### 5.8 Terminal integrada real (PTY nativo)
Archivos: [`src-tauri/src/pty.rs`](src-tauri/src/pty.rs), [`src/components/TerminalPanel.tsx`](src/components/TerminalPanel.tsx)

- Usa `portable-pty` en Rust con el *login shell* del usuario (`$SHELL -l`), cargando el `PATH` completo del sistema (Homebrew, `uv`, `git`, `claude`, `codex`, `opencode`, `agy`, `gemini`).
- Si el proyecto abierto contiene `.venv/bin` o `venv/bin`, lo antepone automáticamente al `PATH` y exporta `VIRTUAL_ENV`.
- Incluye un botón opcional en la cabecera (configurable en Ajustes) para abrir en 1 clic tu CLI de IA configurado directo en la carpeta del proyecto cuando quieras una sesión completa de agente.
- Renderizado con `@xterm/xterm` + `@xterm/addon-fit`, colores truecolor sincronizados con el tema activo de Runa y soporte completo de `SIGWINCH` al redimensionar.
- **Arranque perezoso y persistencia:** no consume ningún proceso hasta abrirla; al ocultarla con `` Ctrl+` `` o el botón `>_`, mantiene viva la sesión en curso.

---

## Interfaz y flujo de trabajo

- **Menú nativo del SO (`src-tauri/src/menu.rs`):** `Runa`, `Archivo` (`Nuevo`, `Abrir carpeta`, `Abrir archivo`, `Guardar`, `Guardar como`, `Exportar .ipynb`, `Exportar HTML`), `Edición` y `Ver`.
- **Barra superior minimalista:** toggle del panel lateral, logo + nombre del archivo activo a la izquierda; switcher de layout con 3 íconos (`Solo Código` | `Código + Resultado` | `Solo Resultado`) a la derecha.
- **Multi-pestaña compacta (`30px`):** abre varios `.py` / `.ipynb` de la misma carpeta compartiendo el worker en RAM (`0 ms` al cambiar de pestaña), indicador `•` de cambios sin guardar, `Cmd+W` o clic central para cerrar.
- **Rail izquierdo y cajón redimensionable:**
  - **Índice de celdas (Outline):** filas compactas de `24px`, jerarquía automática desde `# / ## / ###`, badges `PY`/`SQL`, filtro **`Títulos`**, indicadores de estado por excepción (`error` rojo, `stale` ámbar, `running` pulso) y scroll suave a la celda.
  - **Archivos por tipo:** lista compacta estilo VS Code agrupada en *Datasets* y *Documentos* con orden natural numérico, refresco automático en caliente, botones rápidos (`Nuevo`, `Abrir`, `+ CSV`, `Carpeta`, `+` crear archivo en disco, `↻`) y acciones inline de **renombrar (`✎`)** y **eliminar con confirmación (`🗑`)** confinadas de forma segura al workspace.
  - **Variables en RAM:** inspección directa de DataFrames, Series y objetos en memoria.
  - **Conexiones DB:** gestión visual de conexiones `ATTACH` de DuckDB.
  - **Terminal integrada (`>_`):** panel inferior redimensionable con acceso rápido opcional a tu CLI de IA.
  - **Librerías (`uv`):** autocompletado curado de ~60 librerías de Data Science/ML/DB con alias de import, estado instalado e instalación en 1 clic.
  - **Configuración:** idioma (**English** por defecto / **Español** con sincronización del menú nativo del SO), 10 temas clásicos (**Runa Oscuro**, **Midnight**, **Dracula**, **Tokyo Night**, **Nord**, **Monokai**, **Gruvbox Dark**, **Catppuccin Mocha**, **Solarized Dark**, **Claro**), fuente/tamaño del editor, números de línea, ajuste de línea, **Sintaxis estricta (Ruff)**, límite de muestreo, formato SQL (`pandas` / `polars`) y selector/prueba de **CLI local para sugerencias bajo demanda**.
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
| `Cmd + N` / `Cmd + W` | Nuevo documento / Cerrar pestaña activa |
| `Cmd + O` | Abrir archivo (`.py` / `.ipynb`) |
| `Cmd + Shift + O` | Abrir carpeta de proyecto |
| `Cmd + S` / `Cmd + Shift + S` | Guardar / Guardar como |
| `Cmd + B` | Mostrar / ocultar barra lateral |
| `` Ctrl + ` `` | Mostrar / ocultar terminal integrada |
| `Ctrl + Space` | Forzar autocompletado determinista (Jedi / DuckDB) |
| `Alt + \` | Pedir sugerencia en texto fantasma en el cursor (CLI local) |
| `Cmd + K` | Abrir cajita efímera de 1 línea para sugerencia en la línea actual |
| `Tab` / `Cmd + →` / `Esc` | Aceptar sugerencia completa / palabra por palabra / cancelar |
| `Shift + Alt + F` | Formatear celda Python con `ruff format` |
| `Cmd + /` | Comentar / descomentar línea o bloque |
| `Cmd + D` | Seleccionar siguiente ocurrencia (multi-cursor) |
| `Cmd + F` | Buscar y reemplazar dentro de la celda |
| `Alt + ↑` / `Alt + ↓` | Mover línea arriba / abajo |
| `Shift + Alt + ↓` | Duplicar línea |

---

## Comparativa técnica

| Capacidad | **Runa** | JupyterLab | VS Code + Jupyter | RunJS |
| :--- | :---: | :---: | :---: | :---: |
| Tamaño instalador | **~7.0 MiB** | Navegador + servidor Python | ~350–450 MiB (Electron) | ~120 MiB (Electron) |
| Arranque en frío | **< 1s** | 3–8s | 2–5s | ~1.5s |
| Formato nativo Git-friendly | **Sí (`.py` PEP 723)** | No (`.ipynb` JSON) | `.ipynb` / `# %%` | `.js` / `.ts` |
| Compatible `.ipynb` (import/export) | **Sí** | Sí | Sí | No |
| DuckDB SQL zero-copy nativo | **Sí** | Vía extensión/código | Vía extensión/código | No |
| Vista Documento viva + código lado a lado | **Sí** | No | No | Sí (solo salida JS) |
| Gestión `.venv` + cambio Python en 1 clic | **Sí (`uv`)** | Manual | Parcial | N/A |
| Monitor CPU/RAM por árbol de proceso | **Sí (`PGID`)** | Extensión | No | No |
| Terminal PTY integrada con `.venv` | **Sí** | Sí (web) | Sí | No |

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

### 3. Suite completa de validación (`233 tests`)
```bash
# Comando único: corre Vitest (84) + tsc/vite build + Cargo test (54) + Pytest (95)
pnpm check

# O por separado:
pnpm test                                                          # 84 tests Vitest (src/lib/)
pnpm build                                                         # tsc + vite build
pnpm test:rust                                                     # 54 tests Cargo (src-tauri/)
pnpm test:worker                                                   # 95 tests Pytest (worker/ + E2E UDS)
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

### 4. Compilar aplicación nativa para macOS (`.app` y `.dmg`)
```bash
pnpm tauri build
```
Los artefactos se generan en:
- `src-tauri/target/release/bundle/macos/Runa.app`
- `src-tauri/target/release/bundle/dmg/Runa_0.2.0_aarch64.dmg`

---

## Documentación para Contribuidores y Agentes de IA

Si quieres revisar el código fuente, contribuir con una mejora o trabajar con un agente de programación (Claude Code, Codex, OpenCode, Gemini CLI, Antigravity, Cursor, Zed), parte por aquí:

- **[`AGENTS.md`](AGENTS.md)** — Mapa rápido del repositorio, invariantes de bajo nivel no negociables, comandos de verificación y recetas para extender Runa sin romper contratos.
- **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** — Diseño detallado de las 3 capas, supervisor POSIX por `PGID`, ciclo de ejecución sin Jupyter y límites entre módulos.
- **[`docs/IPC_CONTRACTS.md`](docs/IPC_CONTRACTS.md)** — Especificación completa de comandos Tauri, eventos Tauri y protocolo UDS JSON-RPC 2.0 del worker Python.
- **[`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)** — Setup local, disciplina de pruebas, reglas cross-platform en Rust, diagramas internos (`docs/diagrams/`) y flujo de releases.

---

## Roadmap

Consulta el desglose completo por hitos en **[`ROADMAP.md`](ROADMAP.md)**.

- [x] **Firma y notarización macOS (Apple Developer ID):** instalación directa sin advertencias de Gatekeeper (`aarch64` + `x64`).
- [x] **Soporte Windows nativo:** instaladores `x64` NSIS + MSI y transporte loopback TCP para el worker.
- [x] **`v0.1.3` — Cierre sin fricción de `0.1`:** `display()` compatible con IPython/Colab, banner de recarga ante cambios externos en disco e instalación guiada de `uv` en 1 clic.
- [x] **`v0.2.0` — Motor v2 (Streaming + Debugger DAP + Desacoplamiento):** protocolo asíncrono con notificaciones push, streaming en vivo de `stdout`/`stderr`, debugger integrado sobre DAP (breakpoints clickeables, stepping, panel lateral Run & Debug, locales con DataFrames y evaluador) y motor `runa-worker` desacoplado con adaptadores.
- [ ] **`v0.3.0` — Motor Frontend Desacoplado, Estética de Instrumento, Asistente de Exportación y Git:** separar el modelo de documento del renderizador de vista (editor continuo de scripts/texto vs. celdas de notebook sobre el mismo archivo), ventana dedicada de Configuración (`Cmd+,`), motor de fuentes del SO / Nerd Fonts + ligaduras, asistente interactivo de exportación (selección de celdas + vista previa a HTML/PDF/Markdown/`.ipynb` limpio), Git integrado liviano (status, diff visual e historial) y búsqueda global.
- [ ] **`v0.4.0` — Seguridad y Distribución:** credenciales DB en OS Keychain, auto-updater de Tauri, Homebrew Cask / Winget, gráficos interactivos opcionales y `runapy.app`.
- [ ] **Puente MCP local solo-lectura (opcional):** exponer esquemas en RAM y último traceback al CLI que corre en la terminal integrada sin copiar ni pegar contexto.

---

<div align="center">
  <sub>Hecho con respeto por el hardware, el bajo nivel y el tiempo de quienes trabajan con datos.</sub>
</div>
