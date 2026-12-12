export interface PypiPackageInfo {
  name: string;
  aliases: string[];
  category:
  | "Datos"
  | "ML"
  | "Visualización"
  | "Series / Stats"
  | "Deep Learning"
  | "IO / DB"
  | "Utils";
  description: string;
}

export interface PypiSuggestion extends PypiPackageInfo {
  installed: boolean;
}

export const PYPI_CATALOG: PypiPackageInfo[] = [
  // Data
  { name: "pandas", aliases: ["pd", "dataframe"], category: "Datos", description: "DataFrames y análisis tabular" },
  { name: "polars", aliases: ["pl", "rust", "dataframe"], category: "Datos", description: "DataFrames ultrarrápidos en Rust" },
  { name: "numpy", aliases: ["np", "array", "matriz"], category: "Datos", description: "Cálculo numérico y álgebra lineal" },
  { name: "duckdb", aliases: ["sql", "olap", "parquet"], category: "Datos", description: "Motor SQL analítico in-process" },
  { name: "pyarrow", aliases: ["arrow", "parquet"], category: "Datos", description: "Apache Arrow y lectura Parquet" },
  { name: "scipy", aliases: ["stats", "optimizacion"], category: "Datos", description: "Cómputo científico y estadística" },
  { name: "dask", aliases: ["bigdata", "paralelo"], category: "Datos", description: "Cómputo paralelo out-of-core" },

  // Machine Learning
  { name: "scikit-learn", aliases: ["sklearn", "ml", "regresion", "clasificacion"], category: "ML", description: "Machine Learning clásico (import sklearn)" },
  { name: "xgboost", aliases: ["xgb", "boosting", "trees"], category: "ML", description: "Gradient Boosting de alto rendimiento" },
  { name: "lightgbm", aliases: ["lgbm", "lgb", "boosting"], category: "ML", description: "Gradient Boosting rápido de Microsoft" },
  { name: "catboost", aliases: ["boosting", "categoricas"], category: "ML", description: "Gradient Boosting nativo para categóricas" },
  { name: "imbalanced-learn", aliases: ["imblearn", "smote", "desbalanceado"], category: "ML", description: "SMOTE y remuestreo de clases (import imblearn)" },
  { name: "optuna", aliases: ["hiperparametros", "tuning"], category: "ML", description: "Optimización bayesiana de hiperparámetros" },
  { name: "shap", aliases: ["explicabilidad", "xai"], category: "ML", description: "Explicabilidad de modelos ML" },
  { name: "joblib", aliases: ["pickle", "paralelo", "guardar"], category: "ML", description: "Serialización de modelos y paralelismo" },
  { name: "category-encoders", aliases: ["encoding", "target"], category: "ML", description: "Codificadores avanzados para variables categóricas" },
  { name: "yellowbrick", aliases: ["diagnostico", "roc"], category: "ML", description: "Visualizadores de diagnóstico para scikit-learn" },
  { name: "mlflow", aliases: ["experimentos", "tracking"], category: "ML", description: "Tracking de experimentos y modelos" },
  { name: "umap-learn", aliases: ["umap", "reduccion"], category: "ML", description: "Reducción de dimensionalidad UMAP" },

  // Series de Tiempo / Estadística - Time Series/ Statics
  { name: "statsmodels", aliases: ["arima", "sarimax", "ols", "regresion", "adf"], category: "Series / Stats", description: "Modelos estadísticos, OLS y ARIMA/SARIMAX" },
  { name: "prophet", aliases: ["forecast", "series", "meta"], category: "Series / Stats", description: "Pronóstico de series temporales" },
  { name: "pmdarima", aliases: ["auto_arima", "arima", "series"], category: "Series / Stats", description: "Auto-ARIMA para series de tiempo" },
  { name: "sktime", aliases: ["series", "forecast"], category: "Series / Stats", description: "Framework unificado de series temporales" },
  { name: "pingouin", aliases: ["anova", "ttest", "stats"], category: "Series / Stats", description: "Pruebas estadísticas limpias sobre Pandas" },
  { name: "lifelines", aliases: ["supervivencia", "kaplan"], category: "Series / Stats", description: "Análisis de supervivencia" },

  // Visualización / Visualization
  { name: "matplotlib", aliases: ["plt", "plot", "graficos"], category: "Visualización", description: "Gráficos 2D base en Python" },
  { name: "seaborn", aliases: ["sns", "heatmap", "boxplot"], category: "Visualización", description: "Visualización estadística sobre Matplotlib" },
  { name: "plotly", aliases: ["px", "interactivo", "html"], category: "Visualización", description: "Gráficos interactivos HTML" },
  { name: "altair", aliases: ["vega", "declarativo"], category: "Visualización", description: "Visualización declarativa Vega-Lite" },
  { name: "bokeh", aliases: ["interactivo", "dashboard"], category: "Visualización", description: "Gráficos interactivos para navegador" },
  { name: "wordcloud", aliases: ["nlp", "nube", "texto"], category: "Visualización", description: "Nubes de palabras" },
  { name: "missingno", aliases: ["nulos", "faltantes", "eda"], category: "Visualización", description: "Visualización de valores faltantes" },

  // Deep Learning & NLP
  { name: "torch", aliases: ["pytorch", "dl", "redes", "mps"], category: "Deep Learning", description: "PyTorch (soporta Apple Silicon MPS)" },
  { name: "torchvision", aliases: ["vision", "cnn", "imagenes"], category: "Deep Learning", description: "Datasets y modelos de visión para PyTorch" },
  { name: "tensorflow", aliases: ["tf", "keras", "redes"], category: "Deep Learning", description: "TensorFlow / Keras" },
  { name: "transformers", aliases: ["huggingface", "llm", "bert", "nlp"], category: "Deep Learning", description: "Modelos preentrenados Hugging Face" },
  { name: "sentence-transformers", aliases: ["embeddings", "rag", "nlp"], category: "Deep Learning", description: "Embeddings semánticos de texto" },
  { name: "spacy", aliases: ["nlp", "texto", "token"], category: "Deep Learning", description: "Procesamiento de lenguaje natural industrial" },
  { name: "nltk", aliases: ["nlp", "stopwords", "texto"], category: "Deep Learning", description: "Toolkit clásico de NLP" },
  { name: "opencv-python", aliases: ["cv2", "imagenes", "vision"], category: "Deep Learning", description: "Visión por computadora (import cv2)" },
  { name: "pillow", aliases: ["pil", "imagenes"], category: "Deep Learning", description: "Procesamiento de imágenes (import PIL)" },

  // IO / Bases de Datos / Excel - IO / Databases / Excel
  { name: "openpyxl", aliases: ["excel", "xlsx"], category: "IO / DB", description: "Lectura y escritura de Excel .xlsx" },
  { name: "xlrd", aliases: ["excel", "xls"], category: "IO / DB", description: "Lectura de Excel legacy .xls" },
  { name: "xlsxwriter", aliases: ["excel", "xlsx"], category: "IO / DB", description: "Escritura rápida de archivos Excel" },
  { name: "sqlalchemy", aliases: ["orm", "sql", "db"], category: "IO / DB", description: "Toolkit SQL y ORM para Python" },
  { name: "psycopg2-binary", aliases: ["postgres", "postgresql", "pg"], category: "IO / DB", description: "Driver PostgreSQL" },
  { name: "pymysql", aliases: ["mysql", "mariadb"], category: "IO / DB", description: "Driver MySQL puro en Python" },
  { name: "requests", aliases: ["http", "api", "web"], category: "IO / DB", description: "Cliente HTTP simple" },
  { name: "httpx", aliases: ["http", "async", "api"], category: "IO / DB", description: "Cliente HTTP moderno sync/async" },
  { name: "beautifulsoup4", aliases: ["bs4", "scraping", "html"], category: "IO / DB", description: "Web scraping y parseo HTML (import bs4)" },
  { name: "lxml", aliases: ["xml", "html", "xpath"], category: "IO / DB", description: "Parser rápido XML/HTML" },
  { name: "pypdf", aliases: ["pdf", "documentos"], category: "IO / DB", description: "Lectura y manipulación de PDFs" },

  // Utilidades / Utilities
  { name: "tqdm", aliases: ["progreso", "barra"], category: "Utils", description: "Barras de progreso rápidas" },
  { name: "pyyaml", aliases: ["yaml", "yml", "config"], category: "Utils", description: "Parser YAML (import yaml)" },
  { name: "python-dotenv", aliases: ["dotenv", "env", "secretos"], category: "Utils", description: "Carga variables desde .env" },
  { name: "pydantic", aliases: ["validacion", "modelos"], category: "Utils", description: "Validación de datos con type hints" },
  { name: "faker", aliases: ["sintetico", "datos", "mock"], category: "Utils", description: "Generación de datos sintéticos" },
  { name: "rich", aliases: ["consola", "tablas", "colores"], category: "Utils", description: "Texto enriquecido y tablas en terminal" },
  { name: "sympy", aliases: ["algebra", "simbolico", "calculo"], category: "Utils", description: "Matemática simbólica" },
  { name: "networkx", aliases: ["grafos", "redes"], category: "Utils", description: "Análisis de grafos y redes" },
  { name: "geopandas", aliases: ["gis", "mapas", "geo"], category: "Utils", description: "DataFrames geoespaciales" },
];

function normalizeDepName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .split(/[<>=!~;\s[]/)[0]
    .replace(/_/g, "-");
}

export function searchPypiCatalog(
  query: string,
  installedDeps: string[],
  limit = 8
): PypiSuggestion[] {
  const installedSet = new Set(installedDeps.map(normalizeDepName));
  const q = query.trim().toLowerCase().replace(/_/g, "-");

  if (!q) {
    // Show top recommended uninstalled packages first when input is empty
    const defaults = [
      "scikit-learn",
      "seaborn",
      "xgboost",
      "statsmodels",
      "plotly",
      "openpyxl",
      "scipy",
      "lightgbm",
    ];
    return defaults
      .map((name) => PYPI_CATALOG.find((p) => p.name === name))
      .filter((p): p is PypiPackageInfo => !!p)
      .map((p) => ({ ...p, installed: installedSet.has(normalizeDepName(p.name)) }))
      .slice(0, limit);
  }

  const scored: { pkg: PypiPackageInfo; score: number }[] = [];
  for (const pkg of PYPI_CATALOG) {
    const normName = normalizeDepName(pkg.name);
    let score = 0;
    if (normName === q) {
      score = 100;
    } else if (pkg.aliases.some((a) => a.toLowerCase() === q)) {
      score = 95;
    } else if (normName.startsWith(q)) {
      score = 80;
    } else if (pkg.aliases.some((a) => a.toLowerCase().startsWith(q))) {
      score = 70;
    } else if (normName.includes(q)) {
      score = 55;
    } else if (pkg.aliases.some((a) => a.toLowerCase().includes(q))) {
      score = 45;
    } else if (
      pkg.description.toLowerCase().includes(q) ||
      pkg.category.toLowerCase().includes(q)
    ) {
      score = 30;
    }

    if (score > 0) {
      scored.push({ pkg, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.pkg.name.localeCompare(b.pkg.name));

  return scored.slice(0, limit).map(({ pkg }) => ({
    ...pkg,
    installed: installedSet.has(normalizeDepName(pkg.name)),
  }));
}
