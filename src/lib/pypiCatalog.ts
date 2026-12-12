export interface PypiPackageInfo {
  name: string;
  aliases: string[];
  category:
  | "Data"
  | "ML"
  | "Visualization"
  | "Time Series / Stats"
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
  { name: "pandas", aliases: ["pd", "dataframe"], category: "Data", description: "DataFrames and tabular data analysis" },
  { name: "polars", aliases: ["pl", "rust", "dataframe"], category: "Data", description: "Blazingly fast DataFrames in Rust" },
  { name: "numpy", aliases: ["np", "array", "matriz"], category: "Data", description: "Numerical computing and linear algebra" },
  { name: "duckdb", aliases: ["sql", "olap", "parquet"], category: "Data", description: "In-process analytical SQL engine" },
  { name: "pyarrow", aliases: ["arrow", "parquet"], category: "Data", description: "Apache Arrow and Parquet I/O" },
  { name: "scipy", aliases: ["stats", "optimizacion"], category: "Data", description: "Scientific computing and statistics" },
  { name: "dask", aliases: ["bigdata", "paralelo"], category: "Data", description: "Parallel out-of-core computing" },

  // Machine Learning
  { name: "scikit-learn", aliases: ["sklearn", "ml", "regresion", "clasificacion"], category: "ML", description: "Classical Machine Learning (import sklearn)" },
  { name: "xgboost", aliases: ["xgb", "boosting", "trees"], category: "ML", description: "High-performance Gradient Boosting" },
  { name: "lightgbm", aliases: ["lgbm", "lgb", "boosting"], category: "ML", description: "Fast Gradient Boosting by Microsoft" },
  { name: "catboost", aliases: ["boosting", "categoricas"], category: "ML", description: "Gradient Boosting with native categorical support" },
  { name: "imbalanced-learn", aliases: ["imblearn", "smote", "desbalanceado"], category: "ML", description: "SMOTE and class resampling (import imblearn)" },
  { name: "optuna", aliases: ["hiperparametros", "tuning"], category: "ML", description: "Bayesian hyperparameter optimization" },
  { name: "shap", aliases: ["explicabilidad", "xai"], category: "ML", description: "ML model explainability" },
  { name: "joblib", aliases: ["pickle", "paralelo", "guardar"], category: "ML", description: "Model serialization and parallelism" },
  { name: "category-encoders", aliases: ["encoding", "target"], category: "ML", description: "Advanced categorical feature encoders" },
  { name: "yellowbrick", aliases: ["diagnostico", "roc"], category: "ML", description: "Diagnostic visualizers for scikit-learn" },
  { name: "mlflow", aliases: ["experimentos", "tracking"], category: "ML", description: "Experiment and model tracking" },
  { name: "umap-learn", aliases: ["umap", "reduccion"], category: "ML", description: "UMAP dimensionality reduction" },

  // Time Series / Statistics
  { name: "statsmodels", aliases: ["arima", "sarimax", "ols", "regresion", "adf"], category: "Time Series / Stats", description: "Statistical models, OLS, and ARIMA/SARIMAX" },
  { name: "prophet", aliases: ["forecast", "series", "meta"], category: "Time Series / Stats", description: "Time-series forecasting" },
  { name: "pmdarima", aliases: ["auto_arima", "arima", "series"], category: "Time Series / Stats", description: "Auto-ARIMA for time series" },
  { name: "sktime", aliases: ["series", "forecast"], category: "Time Series / Stats", description: "Unified time-series framework" },
  { name: "pingouin", aliases: ["anova", "ttest", "stats"], category: "Time Series / Stats", description: "Clean statistical tests on Pandas" },
  { name: "lifelines", aliases: ["supervivencia", "kaplan"], category: "Time Series / Stats", description: "Survival analysis" },

  // Visualization
  { name: "matplotlib", aliases: ["plt", "plot", "graficos"], category: "Visualization", description: "Core 2D plotting library for Python" },
  { name: "seaborn", aliases: ["sns", "heatmap", "boxplot"], category: "Visualization", description: "Statistical visualization built on Matplotlib" },
  { name: "plotly", aliases: ["px", "interactivo", "html"], category: "Visualization", description: "Interactive HTML charts" },
  { name: "altair", aliases: ["vega", "declarativo"], category: "Visualization", description: "Declarative Vega-Lite visualization" },
  { name: "bokeh", aliases: ["interactivo", "dashboard"], category: "Visualization", description: "Interactive browser visualizations" },
  { name: "wordcloud", aliases: ["nlp", "nube", "texto"], category: "Visualization", description: "Word clouds" },
  { name: "missingno", aliases: ["nulos", "faltantes", "eda"], category: "Visualization", description: "Missing-data visualization" },

  // Deep Learning & NLP
  { name: "torch", aliases: ["pytorch", "dl", "redes", "mps"], category: "Deep Learning", description: "PyTorch (supports Apple Silicon MPS)" },
  { name: "torchvision", aliases: ["vision", "cnn", "imagenes"], category: "Deep Learning", description: "Vision datasets and models for PyTorch" },
  { name: "tensorflow", aliases: ["tf", "keras", "redes"], category: "Deep Learning", description: "TensorFlow / Keras" },
  { name: "transformers", aliases: ["huggingface", "llm", "bert", "nlp"], category: "Deep Learning", description: "Hugging Face pretrained models" },
  { name: "sentence-transformers", aliases: ["embeddings", "rag", "nlp"], category: "Deep Learning", description: "Semantic text embeddings" },
  { name: "spacy", aliases: ["nlp", "texto", "token"], category: "Deep Learning", description: "Industrial-strength NLP" },
  { name: "nltk", aliases: ["nlp", "stopwords", "texto"], category: "Deep Learning", description: "Classic NLP toolkit" },
  { name: "opencv-python", aliases: ["cv2", "imagenes", "vision"], category: "Deep Learning", description: "Computer vision (import cv2)" },
  { name: "pillow", aliases: ["pil", "imagenes"], category: "Deep Learning", description: "Image processing (import PIL)" },

  // IO / Databases / Excel
  { name: "openpyxl", aliases: ["excel", "xlsx"], category: "IO / DB", description: "Read and write Excel .xlsx files" },
  { name: "xlrd", aliases: ["excel", "xls"], category: "IO / DB", description: "Read legacy Excel .xls files" },
  { name: "xlsxwriter", aliases: ["excel", "xlsx"], category: "IO / DB", description: "Fast Excel file writer" },
  { name: "sqlalchemy", aliases: ["orm", "sql", "db"], category: "IO / DB", description: "SQL toolkit and ORM for Python" },
  { name: "psycopg2-binary", aliases: ["postgres", "postgresql", "pg"], category: "IO / DB", description: "PostgreSQL database driver" },
  { name: "pymysql", aliases: ["mysql", "mariadb"], category: "IO / DB", description: "Pure-Python MySQL driver" },
  { name: "requests", aliases: ["http", "api", "web"], category: "IO / DB", description: "Simple HTTP client" },
  { name: "httpx", aliases: ["http", "async", "api"], category: "IO / DB", description: "Modern sync/async HTTP client" },
  { name: "beautifulsoup4", aliases: ["bs4", "scraping", "html"], category: "IO / DB", description: "Web scraping and HTML parsing (import bs4)" },
  { name: "lxml", aliases: ["xml", "html", "xpath"], category: "IO / DB", description: "Fast XML/HTML parser" },
  { name: "pypdf", aliases: ["pdf", "documentos"], category: "IO / DB", description: "Read and manipulate PDFs" },

  // Utilities
  { name: "tqdm", aliases: ["progreso", "barra"], category: "Utils", description: "Fast progress bars" },
  { name: "pyyaml", aliases: ["yaml", "yml", "config"], category: "Utils", description: "YAML parser (import yaml)" },
  { name: "python-dotenv", aliases: ["dotenv", "env", "secretos"], category: "Utils", description: "Load environment variables from .env" },
  { name: "pydantic", aliases: ["validacion", "modelos"], category: "Utils", description: "Data validation with Python type hints" },
  { name: "faker", aliases: ["sintetico", "datos", "mock"], category: "Utils", description: "Synthetic data generation" },
  { name: "rich", aliases: ["consola", "tablas", "colores"], category: "Utils", description: "Rich terminal formatting and tables" },
  { name: "sympy", aliases: ["algebra", "simbolico", "calculo"], category: "Utils", description: "Symbolic mathematics" },
  { name: "networkx", aliases: ["grafos", "redes"], category: "Utils", description: "Graph and network analysis" },
  { name: "geopandas", aliases: ["gis", "mapas", "geo"], category: "Utils", description: "Geospatial DataFrames" },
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
