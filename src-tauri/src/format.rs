use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum CellType {
    Md,
    Sql,
    Py,
    Html,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Cell {
    pub id: String,
    pub cell_type: CellType,
    pub out_var: Option<String>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DocumentFile {
    pub dependencies: Vec<String>,
    pub cells: Vec<Cell>,
}

pub fn serialize_document(doc: &DocumentFile) -> String {
    let mut out = String::new();
    out.push_str("# /// script\n");
    out.push_str("# requires-python = \">=3.11\"\n");
    let deps: Vec<String> = doc
        .dependencies
        .iter()
        .map(|d| format!("\"{}\"", d))
        .collect();
    out.push_str(&format!("# dependencies = [{}]\n", deps.join(", ")));
    out.push_str("# ///\n\n");

    for cell in &doc.cells {
        let kind = match cell.cell_type {
            CellType::Md => "md",
            CellType::Sql => "sql",
            CellType::Py => "py",
            CellType::Html => "html",
        };
        if let Some(ref out_var) = cell.out_var {
            out.push_str(&format!("# %% [{}] id={} out={}\n", kind, cell.id, out_var));
        } else {
            out.push_str(&format!("# %% [{}] id={}\n", kind, cell.id));
        }

        match cell.cell_type {
            CellType::Py => {
                out.push_str(&cell.content);
                if !cell.content.ends_with('\n') {
                    out.push('\n');
                }
            }
            CellType::Md | CellType::Sql | CellType::Html => {
                for line in cell.content.lines() {
                    out.push_str("# ");
                    out.push_str(line);
                    out.push('\n');
                }
            }
        }
        out.push('\n');
    }
    out
}

pub fn parse_document(raw: &str) -> DocumentFile {
    let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let mut dependencies = Vec::new();
    let mut cells = Vec::new();

    let mut in_pep723 = false;
    let mut in_deps = false;
    let mut preamble_lines: Vec<String> = Vec::new();
    let mut cur_id: Option<String> = None;
    let mut cur_type = CellType::Py;
    let mut cur_out: Option<String> = None;
    let mut cur_lines: Vec<String> = Vec::new();

    let push_dep_items = |fragment: &str, deps: &mut Vec<String>| {
        for item in fragment.split(',') {
            let clean = item.trim().trim_matches('"').trim_matches('\'');
            if !clean.is_empty() {
                deps.push(clean.to_string());
            }
        }
    };

    let flush_preamble = |cells: &mut Vec<Cell>, preamble_lines: &mut Vec<String>| {
        if preamble_lines.iter().any(|l| !l.trim().is_empty()) {
            let start = preamble_lines
                .iter()
                .position(|l| !l.trim().is_empty())
                .unwrap_or(0);
            let content = preamble_lines[start..].join("\n").trim_end().to_string();
            cells.push(Cell {
                id: format!("c{}", cells.len() + 1),
                cell_type: CellType::Py,
                out_var: None,
                content,
            });
        }
        preamble_lines.clear();
    };

    let flush = |cells: &mut Vec<Cell>,
                 cur_id: &mut Option<String>,
                 cur_type: &CellType,
                 cur_out: &mut Option<String>,
                 cur_lines: &mut Vec<String>| {
        if let Some(id) = cur_id.take() {
            let content = cur_lines.join("\n").trim_end().to_string();
            cells.push(Cell {
                id,
                cell_type: cur_type.clone(),
                out_var: cur_out.take(),
                content,
            });
            cur_lines.clear();
        }
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed == "# /// script" {
            in_pep723 = true;
            in_deps = false;
            continue;
        }
        if in_pep723 {
            if trimmed == "# ///" {
                in_pep723 = false;
                in_deps = false;
            } else if in_deps {
                let toml_line = trimmed.strip_prefix('#').unwrap_or(trimmed).trim();
                if toml_line.is_empty() || toml_line.starts_with('#') {
                    continue;
                }
                if let Some((before_close, _)) = toml_line.split_once(']') {
                    push_dep_items(before_close, &mut dependencies);
                    in_deps = false;
                } else {
                    push_dep_items(toml_line, &mut dependencies);
                }
            } else if let Some(rest) = trimmed.strip_prefix("# dependencies = [") {
                if let Some((inner, _)) = rest.split_once(']') {
                    push_dep_items(inner, &mut dependencies);
                } else {
                    push_dep_items(rest, &mut dependencies);
                    in_deps = true;
                }
            }
            continue;
        }

        if let Some(header) = trimmed.strip_prefix("# %% [") {
            if cur_id.is_none() {
                flush_preamble(&mut cells, &mut preamble_lines);
            } else {
                flush(
                    &mut cells,
                    &mut cur_id,
                    &cur_type,
                    &mut cur_out,
                    &mut cur_lines,
                );
            }
            if let Some((kind_str, rest)) = header.split_once(']') {
                cur_type = match kind_str.trim().to_ascii_lowercase().as_str() {
                    "md" | "markdown" => CellType::Md,
                    "sql" => CellType::Sql,
                    "html" => CellType::Html,
                    _ => CellType::Py,
                };
                let mut id = format!("c{}", cells.len() + 1);
                let mut out_var = None;
                for tok in rest.split_whitespace() {
                    if let Some(v) = tok.strip_prefix("id=") {
                        if !v.is_empty() {
                            id = v.to_string();
                        }
                    } else if let Some(v) = tok.strip_prefix("out=") {
                        if !v.is_empty() {
                            out_var = Some(v.to_string());
                        }
                    }
                }
                cur_id = Some(id);
                cur_out = out_var;
            }
            continue;
        }

        // Standard VS Code / Jupytext / Spyder `# %%` Python cell marker (without `[type]`)
        if trimmed == "# %%" || trimmed.starts_with("# %% ") {
            if cur_id.is_none() {
                flush_preamble(&mut cells, &mut preamble_lines);
            } else {
                flush(
                    &mut cells,
                    &mut cur_id,
                    &cur_type,
                    &mut cur_out,
                    &mut cur_lines,
                );
            }
            cur_type = CellType::Py;
            cur_id = Some(format!("c{}", cells.len() + 1));
            cur_out = None;
            continue;
        }

        if cur_id.is_some() {
            match cur_type {
                CellType::Py => cur_lines.push(line.to_string()),
                CellType::Md | CellType::Sql | CellType::Html => {
                    if let Some(stripped) = line.strip_prefix("# ") {
                        cur_lines.push(stripped.to_string());
                    } else if line == "#" {
                        cur_lines.push(String::new());
                    } else if !line.is_empty() {
                        cur_lines.push(line.to_string());
                    }
                }
            }
        } else {
            preamble_lines.push(line.to_string());
        }
    }

    if cur_id.is_some() {
        flush(
            &mut cells,
            &mut cur_id,
            &cur_type,
            &mut cur_out,
            &mut cur_lines,
        );
    } else {
        flush_preamble(&mut cells, &mut preamble_lines);
    }

    DocumentFile {
        dependencies,
        cells,
    }
}

pub fn import_ipynb(raw: &str) -> Result<DocumentFile, String> {
    let raw = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let nb: serde_json::Value =
        serde_json::from_str(raw).map_err(|e| format!("Invalid .ipynb JSON: {}", e))?;
    let raw_cells = nb
        .get("cells")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "The .ipynb file does not contain a 'cells' array".to_string())?;

    let mut cells = Vec::new();
    for (idx, item) in raw_cells.iter().enumerate() {
        let kind = item
            .get("cell_type")
            .and_then(|v| v.as_str())
            .unwrap_or("code");
        let source = match item.get("source") {
            Some(serde_json::Value::Array(lines)) => lines
                .iter()
                .filter_map(|l| l.as_str())
                .collect::<Vec<_>>()
                .join(""),
            Some(serde_json::Value::String(s)) => s.clone(),
            _ => String::new(),
        };

        let id = format!("c{}", idx + 1);
        if kind == "markdown" {
            cells.push(Cell {
                id,
                cell_type: CellType::Md,
                out_var: None,
                content: source.trim_end().to_string(),
            });
        } else if kind == "code" {
            let trimmed = source.trim_start();
            if trimmed.starts_with("%%sql") {
                let mut lines = trimmed.lines();
                let first = lines.next().unwrap_or("");
                let out_var = first
                    .split_whitespace()
                    .nth(1)
                    .filter(|s| !s.starts_with('-'))
                    .map(|s| s.strip_prefix("out=").unwrap_or(s))
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string())
                    .or_else(|| Some(format!("sql_{}", idx + 1)));
                let body = lines.collect::<Vec<_>>().join("\n").trim_end().to_string();
                cells.push(Cell {
                    id,
                    cell_type: CellType::Sql,
                    out_var,
                    content: body,
                });
            } else {
                cells.push(Cell {
                    id,
                    cell_type: CellType::Py,
                    out_var: None,
                    content: source.trim_end().to_string(),
                });
            }
        }
    }

    Ok(DocumentFile {
        dependencies: vec![
            "duckdb".into(),
            "pandas".into(),
            "polars".into(),
            "pyarrow".into(),
            "matplotlib".into(),
        ],
        cells,
    })
}

pub fn export_ipynb(doc: &DocumentFile) -> String {
    let mut nb_cells = Vec::new();
    for cell in &doc.cells {
        let (cell_type, text) = match cell.cell_type {
            CellType::Md | CellType::Html => ("markdown", cell.content.clone()),
            CellType::Py => ("code", cell.content.clone()),
            CellType::Sql => {
                let var = cell.out_var.as_deref().unwrap_or("sql_result");
                let escaped = cell.content.replace("\"\"\"", "\\\"\\\"\\\"");
                (
                    "code",
                    format!(
                        "import duckdb\n{} = duckdb.sql(\"\"\"\n{}\n\"\"\").df()\n{}",
                        var, escaped, var
                    ),
                )
            }
        };

        let source_lines: Vec<String> = text
            .split_inclusive('\n')
            .map(|s| s.to_string())
            .collect();

        let mut entry = serde_json::json!({
            "cell_type": cell_type,
            "metadata": {},
            "source": source_lines,
        });
        if cell_type == "code" {
            entry["execution_count"] = serde_json::Value::Null;
            entry["outputs"] = serde_json::json!([]);
        }
        nb_cells.push(entry);
    }

    let nb = serde_json::json!({
        "nbformat": 4,
        "nbformat_minor": 5,
        "metadata": {
            "kernelspec": {
                "display_name": "Python 3",
                "language": "python",
                "name": "python3"
            },
            "language_info": {
                "name": "python"
            }
        },
        "cells": nb_cells
    });

    serde_json::to_string_pretty(&nb).unwrap_or_else(|_| "{}".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_pep723_all_cell_types() {
        let doc = DocumentFile {
            dependencies: vec![
                "duckdb>=1.1".to_string(),
                "pandas".to_string(),
                "polars".to_string(),
            ],
            cells: vec![
                Cell {
                    id: "c1".to_string(),
                    cell_type: CellType::Md,
                    out_var: None,
                    content: "# Margen por región Q4\n\nExploración local rápida.".to_string(),
                },
                Cell {
                    id: "c2".to_string(),
                    cell_type: CellType::Sql,
                    out_var: Some("ventas".to_string()),
                    content: "SELECT region, SUM(monto) AS total\nFROM raw_sales\nGROUP BY region"
                        .to_string(),
                },
                Cell {
                    id: "c3".to_string(),
                    cell_type: CellType::Py,
                    out_var: None,
                    content: "resumen = ventas.sort_values('total', ascending=False)\nprint(resumen.head())\nresumen"
                        .to_string(),
                },
                Cell {
                    id: "c4".to_string(),
                    cell_type: CellType::Html,
                    out_var: None,
                    content: "<div class=\"kpi\">\n  <strong>Q4</strong>\n</div>".to_string(),
                },
            ],
        };

        let serialized = serialize_document(&doc);
        assert!(serialized.contains("# /// script"));
        assert!(serialized.contains("# dependencies = [\"duckdb>=1.1\", \"pandas\", \"polars\"]"));
        assert!(serialized.contains("# %% [md] id=c1"));
        assert!(serialized.contains("# %% [sql] id=c2 out=ventas"));
        assert!(serialized.contains("# %% [py] id=c3"));
        assert!(serialized.contains("# %% [html] id=c4"));

        let parsed = parse_document(&serialized);
        assert_eq!(parsed, doc);

        // Second round-trip must be byte-for-byte identical
        let serialized_again = serialize_document(&parsed);
        assert_eq!(serialized_again, serialized);
    }

    #[test]
    fn roundtrip_empty_dependencies_and_single_quotes() {
        let raw = "\
# /// script
# requires-python = \">=3.11\"
# dependencies = ['matplotlib', 'pyarrow']
# ///

# %% [py]
x = 1 + 2
x
";
        let parsed = parse_document(raw);
        assert_eq!(parsed.dependencies, vec!["matplotlib", "pyarrow"]);
        assert_eq!(parsed.cells.len(), 1);
        assert_eq!(parsed.cells[0].id, "c1");
        assert_eq!(parsed.cells[0].cell_type, CellType::Py);
        assert_eq!(parsed.cells[0].out_var, None);
        assert_eq!(parsed.cells[0].content, "x = 1 + 2\nx");

        let empty_doc = DocumentFile {
            dependencies: vec![],
            cells: vec![],
        };
        let reparsed = parse_document(&serialize_document(&empty_doc));
        assert_eq!(reparsed, empty_doc);
    }

    #[test]
    fn parses_empty_and_whitespace_only_documents() {
        let empty = parse_document("");
        assert!(empty.dependencies.is_empty());
        assert!(empty.cells.is_empty());

        let ws = parse_document("   \n\n\t\n");
        assert!(ws.dependencies.is_empty());
        assert!(ws.cells.is_empty());
    }

    #[test]
    fn parses_document_without_pep723_block() {
        let raw = "\
# %% [md] id=intro
# Reporte diario

# %% [sql] id=q1 out=resumen
# SELECT 1 AS ok

# %% [py] id=p1
print(resumen)
";
        let doc = parse_document(raw);
        assert!(doc.dependencies.is_empty());
        assert_eq!(doc.cells.len(), 3);
        assert_eq!(doc.cells[0].cell_type, CellType::Md);
        assert_eq!(doc.cells[0].id, "intro");
        assert_eq!(doc.cells[0].content, "Reporte diario");
        assert_eq!(doc.cells[1].cell_type, CellType::Sql);
        assert_eq!(doc.cells[1].out_var.as_deref(), Some("resumen"));
        assert_eq!(doc.cells[1].content, "SELECT 1 AS ok");
        assert_eq!(doc.cells[2].cell_type, CellType::Py);
        assert_eq!(doc.cells[2].content, "print(resumen)");
    }

    #[test]
    fn parses_mixed_single_and_double_quoted_dependencies() {
        let raw = "\
# /// script
# dependencies = [\"duckdb\", 'pandas>=2.0', \"polars\"]
# ///

# %% [py] id=c1
pass
";
        let doc = parse_document(raw);
        assert_eq!(doc.dependencies, vec!["duckdb", "pandas>=2.0", "polars"]);
        assert_eq!(doc.cells.len(), 1);
    }

    #[test]
    fn parses_md_blank_comment_lines_and_auto_ids() {
        let raw = "\
# %% [md]
# Linea 1
#
# Linea 2

# %% [sql] out=top10
# SELECT *
# FROM items
# LIMIT 10
";
        let doc = parse_document(raw);
        assert_eq!(doc.cells.len(), 2);
        assert_eq!(doc.cells[0].id, "c1");
        assert_eq!(doc.cells[0].content, "Linea 1\n\nLinea 2");
        assert_eq!(doc.cells[1].id, "c2");
        assert_eq!(doc.cells[1].out_var.as_deref(), Some("top10"));
        assert_eq!(doc.cells[1].content, "SELECT *\nFROM items\nLIMIT 10");
    }

    #[test]
    fn imports_ipynb_converting_sql_magic_to_native_sql() {
        let raw = serde_json::json!({
            "nbformat": 4,
            "nbformat_minor": 5,
            "cells": [
                {
                    "cell_type": "markdown",
                    "source": ["# Título\n", "Descripción"]
                },
                {
                    "cell_type": "code",
                    "source": ["%%sql ventas\n", "SELECT region, SUM(total)\n", "FROM raw\n", "GROUP BY region\n"]
                },
                {
                    "cell_type": "code",
                    "source": ["%%sql --save\n", "SELECT 42 AS answer"]
                },
                {
                    "cell_type": "code",
                    "source": ["x = ventas.head()\n", "x"]
                }
            ]
        })
        .to_string();

        let doc = import_ipynb(&raw).expect("valid ipynb");
        assert_eq!(doc.cells.len(), 4);
        assert_eq!(doc.cells[0].cell_type, CellType::Md);
        assert_eq!(doc.cells[0].content, "# Título\nDescripción");

        assert_eq!(doc.cells[1].cell_type, CellType::Sql);
        assert_eq!(doc.cells[1].out_var.as_deref(), Some("ventas"));
        assert_eq!(
            doc.cells[1].content,
            "SELECT region, SUM(total)\nFROM raw\nGROUP BY region"
        );

        assert_eq!(doc.cells[2].cell_type, CellType::Sql);
        assert_eq!(doc.cells[2].out_var.as_deref(), Some("sql_3"));
        assert_eq!(doc.cells[2].content, "SELECT 42 AS answer");

        assert_eq!(doc.cells[3].cell_type, CellType::Py);
        assert_eq!(doc.cells[3].content, "x = ventas.head()\nx");
    }

    #[test]
    fn imports_ipynb_string_source_and_rejects_invalid_json() {
        let valid = serde_json::json!({
            "cells": [
                { "cell_type": "code", "source": "print('ok')\n" }
            ]
        })
        .to_string();
        let doc = import_ipynb(&valid).expect("string source should import");
        assert_eq!(doc.cells.len(), 1);
        assert_eq!(doc.cells[0].content, "print('ok')");

        assert!(import_ipynb("{not-json").is_err());
        assert!(import_ipynb("{}").is_err());
    }

    #[test]
    fn exports_ipynb_structure_and_escapes_sql_triple_quotes() {
        let doc = DocumentFile {
            dependencies: vec!["duckdb".into()],
            cells: vec![
                Cell {
                    id: "c1".into(),
                    cell_type: CellType::Sql,
                    out_var: Some("q".into()),
                    content: "SELECT '\"\"\"' AS s".into(),
                },
                Cell {
                    id: "c2".into(),
                    cell_type: CellType::Html,
                    out_var: None,
                    content: "<h1>Hola</h1>".into(),
                },
            ],
        };
        let exported = export_ipynb(&doc);
        let parsed: serde_json::Value = serde_json::from_str(&exported).expect("valid json");
        assert_eq!(parsed["nbformat"], 4);
        assert_eq!(parsed["nbformat_minor"], 5);
        let cells = parsed["cells"].as_array().unwrap();
        assert_eq!(cells.len(), 2);
        assert_eq!(cells[0]["cell_type"], "code");
        let sql_src: String = cells[0]["source"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|v| v.as_str())
            .collect();
        assert!(sql_src.contains("import duckdb"));
        assert!(sql_src.contains("q = duckdb.sql("));
        assert!(sql_src.contains("\\\"\\\"\\\""));
        assert_eq!(cells[1]["cell_type"], "markdown");
    }

    #[test]
    fn ipynb_export_and_import_roundtrip_preserves_md_and_py() {
        let doc = DocumentFile {
            dependencies: vec![
                "duckdb".into(),
                "pandas".into(),
                "polars".into(),
                "pyarrow".into(),
                "matplotlib".into(),
            ],
            cells: vec![
                Cell {
                    id: "c1".into(),
                    cell_type: CellType::Md,
                    out_var: None,
                    content: "## Resumen\n\nTodo ok.".into(),
                },
                Cell {
                    id: "c2".into(),
                    cell_type: CellType::Py,
                    out_var: None,
                    content: "a = 10\nb = 20\na + b".into(),
                },
            ],
        };
        let exported = export_ipynb(&doc);
        let reimported = import_ipynb(&exported).expect("roundtrip import");
        assert_eq!(reimported, doc);
    }

    #[test]
    fn parses_windows_crlf_bom_and_unicode_emojis() {
        let raw = concat!(
            "\u{feff}# /// script\r\n",
            "# requires-python = \">=3.11\"\r\n",
            "# dependencies = [\"duckdb\", \"pandas\"]\r\n",
            "# ///\r\n",
            "\r\n",
            "# %% [md] id=c1\r\n",
            "# Análisis de ventas 🚀\r\n",
            "# Región Ñuble — áéíóú 📊\r\n",
            "\r\n",
            "# %% [py] id=c2\r\n",
            "titulo = \"Año 2026 🎯\"\r\n",
            "print(titulo)\r\n",
        );

        let doc = parse_document(raw);
        assert_eq!(doc.dependencies, vec!["duckdb", "pandas"]);
        assert_eq!(doc.cells.len(), 2);
        assert_eq!(doc.cells[0].cell_type, CellType::Md);
        assert_eq!(
            doc.cells[0].content,
            "Análisis de ventas 🚀\nRegión Ñuble — áéíóú 📊"
        );
        assert!(!doc.cells[0].content.contains('\r'));
        assert_eq!(doc.cells[1].cell_type, CellType::Py);
        assert_eq!(doc.cells[1].content, "titulo = \"Año 2026 🎯\"\nprint(titulo)");
        assert!(!doc.cells[1].content.contains('\r'));
    }

    #[test]
    fn parses_sql_headers_without_out_and_with_extra_spaces() {
        let raw = "\
# %% [sql]
# SELECT 1 AS sin_out

# %% [sql]   out=mi_tabla
# SELECT * FROM raw

# %% [sql]   id=custom_q    out=
# SELECT 2
";
        let doc = parse_document(raw);
        assert_eq!(doc.cells.len(), 3);

        assert_eq!(doc.cells[0].cell_type, CellType::Sql);
        assert_eq!(doc.cells[0].id, "c1");
        assert_eq!(doc.cells[0].out_var, None);
        assert_eq!(doc.cells[0].content, "SELECT 1 AS sin_out");

        assert_eq!(doc.cells[1].cell_type, CellType::Sql);
        assert_eq!(doc.cells[1].id, "c2");
        assert_eq!(doc.cells[1].out_var.as_deref(), Some("mi_tabla"));
        assert_eq!(doc.cells[1].content, "SELECT * FROM raw");

        assert_eq!(doc.cells[2].cell_type, CellType::Sql);
        assert_eq!(doc.cells[2].id, "custom_q");
        assert_eq!(doc.cells[2].out_var, None);
        assert_eq!(doc.cells[2].content, "SELECT 2");
    }

    #[test]
    fn parses_pep723_with_interleaved_comments_and_multiline_dependencies() {
        let single_line = "\
# /// script
# # comentario inicial
# requires-python = \">=3.11\"
#
# # lista de dependencias
# dependencies = [\"duckdb\", \"polars\"]
# # comentario final
# ///

# %% [py] id=c1
x = 1
";
        let doc_single = parse_document(single_line);
        assert_eq!(doc_single.dependencies, vec!["duckdb", "polars"]);
        assert_eq!(doc_single.cells.len(), 1);

        let multi_line = "\
# /// script
# requires-python = \">=3.11\"
# dependencies = [
#   # motor SQL
#   \"duckdb>=1.1\",
#   # dataframes
#   'pandas',
#   \"pyarrow\",
# ]
# # nota final
# ///

# %% [py] id=c1
y = 2
";
        let doc_multi = parse_document(multi_line);
        assert_eq!(
            doc_multi.dependencies,
            vec!["duckdb>=1.1", "pandas", "pyarrow"]
        );
        assert_eq!(doc_multi.cells.len(), 1);
        assert_eq!(doc_multi.cells[0].content, "y = 2");
    }

    #[test]
    fn parses_consecutive_empty_cells_and_roundtrips() {
        let raw = "\
# %% [py] id=e1

# %% [md] id=e2

# %% [sql] id=e3

# %% [html] id=e4

# %% [py] id=e5
ok = True
";
        let doc = parse_document(raw);
        assert_eq!(doc.cells.len(), 5);
        assert_eq!(doc.cells[0].content, "");
        assert_eq!(doc.cells[1].content, "");
        assert_eq!(doc.cells[2].content, "");
        assert_eq!(doc.cells[3].content, "");
        assert_eq!(doc.cells[4].content, "ok = True");

        let reparsed = parse_document(&serialize_document(&doc));
        assert_eq!(reparsed, doc);
    }

    #[test]
    fn imports_ipynb_raw_cells_empty_code_source_variants_and_sql_magic() {
        let nb = serde_json::json!({
            "nbformat": 4,
            "nbformat_minor": 5,
            "cells": [
                {
                    "cell_type": "raw",
                    "source": ["raw metadata ignored"]
                },
                {
                    "cell_type": "code",
                    "source": []
                },
                {
                    "cell_type": "code",
                    "source": ""
                },
                {
                    "cell_type": "code",
                    "source": "%%sql\nSELECT 1 AS uno"
                },
                {
                    "cell_type": "code",
                    "source": ["%%sql out=ventas\n", "SELECT * FROM sales\n"]
                },
                {
                    "cell_type": "markdown",
                    "source": "Resumen único"
                }
            ]
        })
        .to_string();

        // Also test UTF-8 BOM prefix on .ipynb
        let with_bom = format!("\u{feff}{}", nb);
        let doc = import_ipynb(&with_bom).expect("valid ipynb with raw and empty cells");

        // raw cell is skipped, remaining 5 cells preserved
        assert_eq!(doc.cells.len(), 5);

        assert_eq!(doc.cells[0].cell_type, CellType::Py);
        assert_eq!(doc.cells[0].content, "");

        assert_eq!(doc.cells[1].cell_type, CellType::Py);
        assert_eq!(doc.cells[1].content, "");

        assert_eq!(doc.cells[2].cell_type, CellType::Sql);
        assert_eq!(doc.cells[2].out_var.as_deref(), Some("sql_4"));
        assert_eq!(doc.cells[2].content, "SELECT 1 AS uno");

        assert_eq!(doc.cells[3].cell_type, CellType::Sql);
        assert_eq!(doc.cells[3].out_var.as_deref(), Some("ventas"));
        assert_eq!(doc.cells[3].content, "SELECT * FROM sales");

        assert_eq!(doc.cells[4].cell_type, CellType::Md);
        assert_eq!(doc.cells[4].content, "Resumen único");
    }

    #[test]
    fn imports_ipynb_without_cells_returns_clear_error() {
        let missing = serde_json::json!({ "nbformat": 4, "metadata": {} }).to_string();
        let err = import_ipynb(&missing).expect_err("notebook without cells should return Err");
        assert!(err.contains("cells"));

        let non_array = serde_json::json!({ "cells": "not-an-array" }).to_string();
        let err2 = import_ipynb(&non_array).expect_err("cells must be an array");
        assert!(err2.contains("cells"));
    }

    #[test]
    fn parses_plain_python_file_without_cell_markers() {
        let raw = "\
import os

RANDOM_STATE = 42

def get_data(path: str):
    return os.path.abspath(path)
";
        let doc = parse_document(raw);
        assert!(doc.dependencies.is_empty());
        assert_eq!(doc.cells.len(), 1);
        assert_eq!(doc.cells[0].id, "c1");
        assert_eq!(doc.cells[0].cell_type, CellType::Py);
        assert!(doc.cells[0].content.contains("RANDOM_STATE = 42"));
        assert!(doc.cells[0].content.contains("def get_data(path: str):"));
    }

    #[test]
    fn parses_preamble_standard_percent_and_markdown_markers() {
        let raw = "\
# /// script
# dependencies = [\"pandas\"]
# ///

import pandas as pd

# %% [markdown]
# # Exploratory Analysis

# %%
df = pd.DataFrame({'a': [1, 2]})
df.head()
";
        let doc = parse_document(raw);
        assert_eq!(doc.dependencies, vec!["pandas"]);
        assert_eq!(doc.cells.len(), 3);

        assert_eq!(doc.cells[0].cell_type, CellType::Py);
        assert_eq!(doc.cells[0].content, "import pandas as pd");

        assert_eq!(doc.cells[1].cell_type, CellType::Md);
        assert_eq!(doc.cells[1].content, "# Exploratory Analysis");

        assert_eq!(doc.cells[2].cell_type, CellType::Py);
        assert_eq!(
            doc.cells[2].content,
            "df = pd.DataFrame({'a': [1, 2]})\ndf.head()"
        );
    }
}
