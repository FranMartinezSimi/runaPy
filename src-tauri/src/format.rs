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
    let mut dependencies = Vec::new();
    let mut cells = Vec::new();

    let mut in_pep723 = false;
    let mut cur_id: Option<String> = None;
    let mut cur_type = CellType::Py;
    let mut cur_out: Option<String> = None;
    let mut cur_lines: Vec<String> = Vec::new();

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
            continue;
        }
        if in_pep723 {
            if trimmed == "# ///" {
                in_pep723 = false;
            } else if let Some(rest) = trimmed.strip_prefix("# dependencies = [") {
                if let Some(inner) = rest.strip_suffix(']') {
                    for item in inner.split(',') {
                        let clean = item.trim().trim_matches('"').trim_matches('\'');
                        if !clean.is_empty() {
                            dependencies.push(clean.to_string());
                        }
                    }
                }
            }
            continue;
        }

        if let Some(header) = trimmed.strip_prefix("# %% [") {
            flush(
                &mut cells,
                &mut cur_id,
                &cur_type,
                &mut cur_out,
                &mut cur_lines,
            );
            if let Some((kind_str, rest)) = header.split_once(']') {
                cur_type = match kind_str.trim() {
                    "md" => CellType::Md,
                    "sql" => CellType::Sql,
                    "html" => CellType::Html,
                    _ => CellType::Py,
                };
                let mut id = format!("c{}", cells.len() + 1);
                let mut out_var = None;
                for tok in rest.split_whitespace() {
                    if let Some(v) = tok.strip_prefix("id=") {
                        id = v.to_string();
                    } else if let Some(v) = tok.strip_prefix("out=") {
                        out_var = Some(v.to_string());
                    }
                }
                cur_id = Some(id);
                cur_out = out_var;
            }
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
        }
    }

    flush(
        &mut cells,
        &mut cur_id,
        &cur_type,
        &mut cur_out,
        &mut cur_lines,
    );

    DocumentFile {
        dependencies,
        cells,
    }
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
}

pub fn import_ipynb(raw: &str) -> Result<DocumentFile, String> {
    let nb: serde_json::Value =
        serde_json::from_str(raw).map_err(|e| format!("JSON .ipynb inválido: {}", e))?;
    let raw_cells = nb
        .get("cells")
        .and_then(|v| v.as_array())
        .ok_or_else(|| "El archivo .ipynb no contiene un array 'cells'".to_string())?;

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
