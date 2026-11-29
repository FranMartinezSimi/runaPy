use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{App, Emitter, Runtime};

/// Builds the native application menu for Runa (macOS AppMenu + cross-platform File/Edit/View).
pub fn build_app_menu<R: Runtime>(app: &App<R>) -> tauri::Result<Menu<R>> {
    #[cfg(target_os = "macos")]
    let app_menu = SubmenuBuilder::new(app, "Runa")
        .item(&PredefinedMenuItem::about(app, Some("Acerca de Runa"), None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, Some("Ocultar Runa"))?)
        .item(&PredefinedMenuItem::hide_others(app, Some("Ocultar otros"))?)
        .item(&PredefinedMenuItem::show_all(app, Some("Mostrar todo"))?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, Some("Salir de Runa"))?)
        .build()?;

    let new_doc = MenuItemBuilder::with_id("new", "Nuevo documento")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let open_folder = MenuItemBuilder::with_id("open_folder", "Abrir carpeta de proyecto...")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let open_file = MenuItemBuilder::with_id("open_file", "Abrir archivo (.py / .ipynb)...")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let save = MenuItemBuilder::with_id("save", "Guardar")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_as = MenuItemBuilder::with_id("save_as", "Guardar como...")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let export_ipynb_item =
        MenuItemBuilder::with_id("export_ipynb", "Exportar a Jupyter (.ipynb)...").build(app)?;
    let export_html_item =
        MenuItemBuilder::with_id("export_html", "Exportar informe HTML...").build(app)?;

    let file_menu = SubmenuBuilder::new(app, "Archivo")
        .item(&new_doc)
        .separator()
        .item(&open_folder)
        .item(&open_file)
        .separator()
        .item(&save)
        .item(&save_as)
        .separator()
        .item(&export_ipynb_item)
        .item(&export_html_item)
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edición")
        .item(&PredefinedMenuItem::undo(app, Some("Deshacer"))?)
        .item(&PredefinedMenuItem::redo(app, Some("Rehacer"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("Cortar"))?)
        .item(&PredefinedMenuItem::copy(app, Some("Copiar"))?)
        .item(&PredefinedMenuItem::paste(app, Some("Pegar"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("Seleccionar todo"))?)
        .build()?;

    let toggle_sidebar =
        MenuItemBuilder::with_id("toggle_sidebar", "Mostrar / Ocultar panel lateral")
            .accelerator("CmdOrCtrl+B")
            .build(app)?;
    let toggle_terminal = MenuItemBuilder::with_id("toggle_terminal", "Mostrar / Ocultar terminal")
        .accelerator("Ctrl+`")
        .build(app)?;
    let view_code = MenuItemBuilder::with_id("view_code", "Solo Código").build(app)?;
    let view_both = MenuItemBuilder::with_id("view_both", "Código + Resultado").build(app)?;
    let view_result = MenuItemBuilder::with_id("view_result", "Solo Resultado").build(app)?;

    let view_menu = SubmenuBuilder::new(app, "Ver")
        .item(&toggle_sidebar)
        .item(&toggle_terminal)
        .separator()
        .item(&view_code)
        .item(&view_both)
        .item(&view_result)
        .build()?;

    let builder = MenuBuilder::new(app);
    #[cfg(target_os = "macos")]
    let builder = builder.item(&app_menu);

    builder
        .item(&file_menu)
        .item(&edit_menu)
        .item(&view_menu)
        .build()
}

/// Installs the native menu and wires `menu-action` events to the frontend.
pub fn setup_app_menu<R: Runtime>(app: &App<R>) -> tauri::Result<()> {
    let menu = build_app_menu(app)?;
    app.set_menu(menu)?;
    app.on_menu_event(|app_handle, event| {
        let _ = app_handle.emit("menu-action", event.id().as_ref());
    });
    Ok(())
}
