use serde_json::{json, Map, Value};

/// Normalizes the Python worker's JSON-RPC cell result into the flat `ExecutionResult`
/// contract expected by `src/types.ts` and `src/App.tsx`, while remaining compatible
/// if the worker already returns the flat format.
pub fn normalize_cell_result(raw: Value) -> Value {
    let Some(obj) = raw.as_object() else {
        return raw;
    };

    // If the worker already returned the flat ExecutionResult contract (has `duration_ms`
    // and no nested `output`/`error` objects), pass it through directly.
    let has_nested_output = obj.get("output").map(|v| v.is_object()).unwrap_or(false);
    let has_nested_error = obj.get("error").map(|v| v.is_object()).unwrap_or(false);
    if obj.contains_key("duration_ms") && !has_nested_output && !has_nested_error {
        return raw;
    }

    let ok = obj.get("ok").and_then(|v| v.as_bool()).unwrap_or(false);
    let duration_ms = obj
        .get("duration_ms")
        .or_else(|| obj.get("elapsed_ms"))
        .cloned()
        .unwrap_or_else(|| json!(0));
    let stdout = obj
        .get("stdout")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let stderr = obj
        .get("stderr")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut out = Map::new();
    out.insert("ok".into(), json!(ok));
    out.insert("duration_ms".into(), duration_ms);
    out.insert("stdout".into(), json!(stdout));
    out.insert("stderr".into(), json!(stderr));

    // Error details
    if let Some(err_obj) = obj.get("error").and_then(|v| v.as_object()) {
        if let Some(t) = err_obj.get("type") {
            out.insert("error_type".into(), t.clone());
        }
        if let Some(m) = err_obj.get("message") {
            out.insert("error_msg".into(), m.clone());
        }
        if let Some(tb) = err_obj.get("traceback") {
            out.insert("traceback".into(), tb.clone());
        }
    } else {
        for key in ["error_type", "error_msg", "traceback"] {
            if let Some(v) = obj.get(key) {
                out.insert(key.into(), v.clone());
            }
        }
    }

    let images_list: Vec<String> = obj
        .get("images_png_base64")
        .or_else(|| obj.get("images"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let first_image = obj
        .get("image_png_base64")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| images_list.first().cloned());

    let insert_images = |out: &mut Map<String, Value>, img: String, list: &[String]| {
        out.insert("kind".into(), json!("image"));
        out.insert("image_png_base64".into(), json!(img));
        if list.len() > 1 || obj.contains_key("images_png_base64") {
            out.insert("images_png_base64".into(), json!(list));
        }
    };

    if let Some(output_obj) = obj.get("output").and_then(|v| v.as_object()) {
        let output_kind = output_obj
            .get("kind")
            .and_then(|v| v.as_str())
            .unwrap_or("empty");

        // If matplotlib produced a figure and the trailing expression isn't a table,
        // display the chart image in the inspector.
        if output_kind != "table" {
            if let Some(img) = first_image {
                insert_images(&mut out, img, &images_list);
                return Value::Object(out);
            }
        }

        out.insert("kind".into(), json!(output_kind));
        if let Some(v) = output_obj.get("var_name") {
            if !v.is_null() {
                out.insert("var_name".into(), v.clone());
            }
        }

        match output_kind {
            "table" => {
                for key in [
                    "total_rows",
                    "columns",
                    "rows",
                    "memory_bytes",
                    "numeric_stats",
                ] {
                    if let Some(v) = output_obj.get(key) {
                        out.insert(key.into(), v.clone());
                    }
                }
                if let Some(sampled) = output_obj
                    .get("is_sampled")
                    .or_else(|| output_obj.get("sampled"))
                {
                    out.insert("is_sampled".into(), sampled.clone());
                }
                if let Some(full) = output_obj
                    .get("full_row_count")
                    .or_else(|| output_obj.get("total_unfiltered"))
                {
                    if !full.is_null() {
                        out.insert("full_row_count".into(), full.clone());
                    }
                }
            }
            "value" => {
                if let Some(r) = output_obj
                    .get("value_repr")
                    .or_else(|| output_obj.get("repr"))
                {
                    out.insert("value_repr".into(), r.clone());
                }
                if let Some(t) = output_obj
                    .get("value_type")
                    .or_else(|| output_obj.get("type_name"))
                {
                    out.insert("value_type".into(), t.clone());
                }
            }
            "html" => {
                if let Some(h) = output_obj
                    .get("html_output")
                    .or_else(|| output_obj.get("html"))
                {
                    out.insert("html_output".into(), h.clone());
                }
            }
            _ => {}
        }
    } else if let Some(img) = first_image {
        insert_images(&mut out, img, &images_list);
    } else {
        out.insert(
            "kind".into(),
            obj.get("kind").cloned().unwrap_or_else(|| json!("empty")),
        );
        if let Some(h) = obj.get("html_output").or_else(|| obj.get("html")) {
            out.insert("html_output".into(), h.clone());
        }
    }

    Value::Object(out)
}

/// Normalizes the Python worker's `list_vars` response into `{ vars: WorkspaceVar[] }`.
pub fn normalize_vars_result(raw: Value) -> Value {
    let normalize_item = |item: &Value| -> Option<Value> {
        let m = item.as_object()?;
        let name = m.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let dtype = m
            .get("dtype")
            .or_else(|| m.get("type"))
            .and_then(|v| v.as_str())
            .unwrap_or("unknown");
        let summary = m
            .get("summary")
            .or_else(|| m.get("shape"))
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let memory_bytes = m.get("memory_bytes").and_then(|v| v.as_u64()).unwrap_or(0);
        let is_tabular = m
            .get("is_tabular")
            .and_then(|v| v.as_bool())
            .unwrap_or_else(|| dtype.contains("DataFrame") || dtype.contains("Series"));
        let columns = m
            .get("columns")
            .filter(|v| v.is_array())
            .cloned()
            .unwrap_or_else(|| json!([]));
        Some(json!({
            "name": name,
            "dtype": dtype,
            "summary": summary,
            "memory_bytes": memory_bytes,
            "is_tabular": is_tabular,
            "columns": columns,
        }))
    };

    if let Some(arr) = raw.as_array() {
        let mapped: Vec<Value> = arr.iter().filter_map(normalize_item).collect();
        return json!({ "vars": mapped });
    }
    if let Some(arr) = raw.get("vars").and_then(|v| v.as_array()) {
        let mapped: Vec<Value> = arr.iter().filter_map(normalize_item).collect();
        return json!({ "vars": mapped });
    }
    json!({ "vars": [] })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passes_through_flat_payload_unchanged() {
        let flat = json!({
            "ok": true,
            "kind": "image",
            "duration_ms": 18.5,
            "stdout": "rendered\n",
            "stderr": "",
            "image_png_base64": "img1",
            "images_png_base64": ["img1", "img2"]
        });
        let norm = normalize_cell_result(flat.clone());
        assert_eq!(norm, flat);
    }

    #[test]
    fn passes_through_non_object_payload() {
        assert_eq!(normalize_cell_result(Value::Null), Value::Null);
        assert_eq!(normalize_cell_result(json!(42)), json!(42));
    }

    #[test]
    fn normalizes_nested_sql_table_result() {
        let raw = json!({
            "ok": true,
            "elapsed_ms": 14.2,
            "stdout": "",
            "stderr": "",
            "images": [],
            "output": {
                "kind": "table",
                "var_name": "ventas",
                "total_rows": 5000,
                "columns": [{"name": "region", "dtype": "object", "null_pct": 0.0}],
                "rows": [["Norte"]],
                "memory_bytes": 1024,
                "sampled": true,
                "total_unfiltered": 14820
            },
            "error": null
        });
        let norm = normalize_cell_result(raw);
        assert_eq!(norm["ok"], true);
        assert_eq!(norm["kind"], "table");
        assert_eq!(norm["duration_ms"], 14.2);
        assert_eq!(norm["var_name"], "ventas");
        assert_eq!(norm["is_sampled"], true);
        assert_eq!(norm["full_row_count"], 14820);
        assert_eq!(norm["total_rows"], 5000);
        assert_eq!(norm["memory_bytes"], 1024);
    }

    #[test]
    fn normalizes_nested_value_result() {
        let raw = json!({
            "ok": true,
            "elapsed_ms": 2.4,
            "stdout": "hola\n",
            "stderr": "",
            "images": [],
            "output": {
                "kind": "value",
                "var_name": "total",
                "type_name": "float",
                "repr": "1234.5"
            },
            "error": null
        });
        let norm = normalize_cell_result(raw);
        assert_eq!(norm["ok"], true);
        assert_eq!(norm["kind"], "value");
        assert_eq!(norm["duration_ms"], 2.4);
        assert_eq!(norm["stdout"], "hola\n");
        assert_eq!(norm["var_name"], "total");
        assert_eq!(norm["value_type"], "float");
        assert_eq!(norm["value_repr"], "1234.5");
    }

    #[test]
    fn normalizes_nested_html_result() {
        let raw = json!({
            "ok": true,
            "elapsed_ms": 5.0,
            "stdout": "",
            "stderr": "",
            "images": [],
            "output": {
                "kind": "html",
                "html": "<div><b>KPI</b></div>"
            },
            "error": null
        });
        let norm = normalize_cell_result(raw);
        assert_eq!(norm["ok"], true);
        assert_eq!(norm["kind"], "html");
        assert_eq!(norm["duration_ms"], 5.0);
        assert_eq!(norm["html_output"], "<div><b>KPI</b></div>");
    }

    #[test]
    fn normalizes_nested_error_result() {
        let err_raw = json!({
            "ok": false,
            "elapsed_ms": 3.1,
            "stdout": "",
            "stderr": "warn",
            "images": [],
            "output": null,
            "error": {
                "type": "ZeroDivisionError",
                "message": "division by zero",
                "traceback": "Traceback..."
            }
        });
        let err_norm = normalize_cell_result(err_raw);
        assert_eq!(err_norm["ok"], false);
        assert_eq!(err_norm["duration_ms"], 3.1);
        assert_eq!(err_norm["stderr"], "warn");
        assert_eq!(err_norm["error_type"], "ZeroDivisionError");
        assert_eq!(err_norm["error_msg"], "division by zero");
        assert_eq!(err_norm["traceback"], "Traceback...");
    }

    #[test]
    fn normalizes_single_and_multiple_images() {
        let single_raw = json!({
            "ok": true,
            "elapsed_ms": 42.0,
            "stdout": "",
            "stderr": "",
            "images": ["iVBORw0KGgo="],
            "output": null,
            "error": null
        });
        let single_norm = normalize_cell_result(single_raw);
        assert_eq!(single_norm["kind"], "image");
        assert_eq!(single_norm["image_png_base64"], "iVBORw0KGgo=");

        let multi_raw = json!({
            "ok": true,
            "elapsed_ms": 88.5,
            "stdout": "",
            "stderr": "",
            "images": ["imgA==", "imgB==", "imgC=="],
            "output": { "kind": "value", "type_name": "NoneType", "repr": "None" },
            "error": null
        });
        let multi_norm = normalize_cell_result(multi_raw);
        assert_eq!(multi_norm["kind"], "image");
        assert_eq!(multi_norm["image_png_base64"], "imgA==");
        assert_eq!(
            multi_norm["images_png_base64"],
            json!(["imgA==", "imgB==", "imgC=="])
        );
    }

    #[test]
    fn normalizes_vars_tabular_scalar_and_columns() {
        let raw_arr = json!([
            {
                "name": "ventas",
                "type": "DataFrame",
                "shape": "5,000 × 4",
                "memory_bytes": 4096,
                "columns": ["region", "monto"]
            },
            {
                "name": "ticket",
                "type": "float",
                "shape": "420.5",
                "memory_bytes": 24
            }
        ]);
        let norm = normalize_vars_result(raw_arr);
        let vars = norm["vars"].as_array().unwrap();
        assert_eq!(vars.len(), 2);
        assert_eq!(vars[0]["name"], "ventas");
        assert_eq!(vars[0]["dtype"], "DataFrame");
        assert_eq!(vars[0]["summary"], "5,000 × 4");
        assert_eq!(vars[0]["is_tabular"], true);
        assert_eq!(vars[0]["columns"], json!(["region", "monto"]));
        assert_eq!(vars[1]["is_tabular"], false);
        assert_eq!(vars[1]["columns"], json!([]));

        let wrapped = json!({
            "vars": [
                {
                    "name": "serie",
                    "dtype": "Series",
                    "summary": "100",
                    "memory_bytes": 800
                }
            ]
        });
        let wrapped_norm = normalize_vars_result(wrapped);
        assert_eq!(wrapped_norm["vars"][0]["is_tabular"], true);
        assert_eq!(normalize_vars_result(json!({})), json!({ "vars": [] }));
    }

    #[test]
    fn handles_primitive_and_array_cell_payloads_without_panic() {
        assert_eq!(normalize_cell_result(Value::Null), Value::Null);
        assert_eq!(normalize_cell_result(json!(123)), json!(123));
        assert_eq!(normalize_cell_result(json!("texto")), json!("texto"));
        assert_eq!(normalize_cell_result(json!(true)), json!(true));
        assert_eq!(normalize_cell_result(json!([1, "a", null])), json!([1, "a", null]));
    }

    #[test]
    fn handles_unknown_output_kind_and_empty_images() {
        let unknown_kind = json!({
            "ok": true,
            "elapsed_ms": 7.5,
            "stdout": "",
            "stderr": "",
            "images": [],
            "output": {
                "kind": "custom_widget",
                "payload": { "x": 1 }
            },
            "error": null
        });
        let norm = normalize_cell_result(unknown_kind);
        assert_eq!(norm["ok"], true);
        assert_eq!(norm["kind"], "custom_widget");
        assert_eq!(norm["duration_ms"], 7.5);
        assert!(norm.get("image_png_base64").is_none());

        let empty_images = json!({
            "ok": true,
            "elapsed_ms": 1.0,
            "images": [],
            "output": null
        });
        let norm_empty = normalize_cell_result(empty_images);
        assert_eq!(norm_empty["kind"], "empty");
        assert!(norm_empty.get("image_png_base64").is_none());
        assert!(norm_empty.get("images_png_base64").is_none());
    }

    #[test]
    fn handles_malformed_vars_payloads_safely() {
        assert_eq!(normalize_vars_result(Value::Null), json!({ "vars": [] }));
        assert_eq!(normalize_vars_result(json!({})), json!({ "vars": [] }));
        assert_eq!(normalize_vars_result(json!(42)), json!({ "vars": [] }));
        assert_eq!(normalize_vars_result(json!("oops")), json!({ "vars": [] }));
        assert_eq!(
            normalize_vars_result(json!({ "vars": null })),
            json!({ "vars": [] })
        );
        assert_eq!(
            normalize_vars_result(json!({ "vars": "not-an-array" })),
            json!({ "vars": [] })
        );

        let partial = json!({
            "vars": [
                null,
                123,
                { "name": "sin_tipo_ni_columnas" },
                { "name": "columnas_null", "type": "DataFrame", "columns": null },
                { "name": "columnas_invalidas", "type": "int", "columns": "nope" }
            ]
        });
        let norm = normalize_vars_result(partial);
        let vars = norm["vars"].as_array().unwrap();
        assert_eq!(vars.len(), 3);

        assert_eq!(vars[0]["name"], "sin_tipo_ni_columnas");
        assert_eq!(vars[0]["dtype"], "unknown");
        assert_eq!(vars[0]["summary"], "");
        assert_eq!(vars[0]["memory_bytes"], 0);
        assert_eq!(vars[0]["is_tabular"], false);
        assert_eq!(vars[0]["columns"], json!([]));

        assert_eq!(vars[1]["name"], "columnas_null");
        assert_eq!(vars[1]["is_tabular"], true);
        assert_eq!(vars[1]["columns"], json!([]));

        assert_eq!(vars[2]["name"], "columnas_invalidas");
        assert_eq!(vars[2]["is_tabular"], false);
        assert_eq!(vars[2]["columns"], json!([]));
    }
}
