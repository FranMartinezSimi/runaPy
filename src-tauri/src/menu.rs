use tauri::menu::{Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{App, Emitter, Manager, Runtime};

pub struct MenuStrings {
    #[cfg(target_os = "macos")]
    pub about: &'static str,
    #[cfg(target_os = "macos")]
    pub hide: &'static str,
    #[cfg(target_os = "macos")]
    pub hide_others: &'static str,
    #[cfg(target_os = "macos")]
    pub show_all: &'static str,
    #[cfg(target_os = "macos")]
    pub quit: &'static str,
    pub file: &'static str,
    pub new_doc: &'static str,
    pub open_folder: &'static str,
    pub open_file: &'static str,
    pub save: &'static str,
    pub save_as: &'static str,
    pub export_ipynb: &'static str,
    pub export_html: &'static str,
    pub edit: &'static str,
    pub undo: &'static str,
    pub redo: &'static str,
    pub cut: &'static str,
    pub copy: &'static str,
    pub paste: &'static str,
    pub select_all: &'static str,
    pub view: &'static str,
    pub toggle_sidebar: &'static str,
    pub toggle_terminal: &'static str,
    pub view_code: &'static str,
    pub view_both: &'static str,
    pub view_result: &'static str,
}

pub fn menu_strings(lang: &str) -> MenuStrings {
    if lang.eq_ignore_ascii_case("es") {
        MenuStrings {
            #[cfg(target_os = "macos")]
            about: "Acerca de Runa",
            #[cfg(target_os = "macos")]
            hide: "Ocultar Runa",
            #[cfg(target_os = "macos")]
            hide_others: "Ocultar otros",
            #[cfg(target_os = "macos")]
            show_all: "Mostrar todo",
            #[cfg(target_os = "macos")]
            quit: "Salir de Runa",
            file: "Archivo",
            new_doc: "Nuevo documento",
            open_folder: "Abrir carpeta de proyecto...",
            open_file: "Abrir archivo (.py / .ipynb)...",
            save: "Guardar",
            save_as: "Guardar como...",
            export_ipynb: "Exportar a Jupyter (.ipynb)...",
            export_html: "Exportar informe HTML...",
            edit: "Edición",
            undo: "Deshacer",
            redo: "Rehacer",
            cut: "Cortar",
            copy: "Copiar",
            paste: "Pegar",
            select_all: "Seleccionar todo",
            view: "Ver",
            toggle_sidebar: "Mostrar / Ocultar panel lateral",
            toggle_terminal: "Mostrar / Ocultar terminal",
            view_code: "Solo Código",
            view_both: "Código + Resultado",
            view_result: "Solo Resultado",
        }
    } else {
        MenuStrings {
            #[cfg(target_os = "macos")]
            about: "About Runa",
            #[cfg(target_os = "macos")]
            hide: "Hide Runa",
            #[cfg(target_os = "macos")]
            hide_others: "Hide Others",
            #[cfg(target_os = "macos")]
            show_all: "Show All",
            #[cfg(target_os = "macos")]
            quit: "Quit Runa",
            file: "File",
            new_doc: "New Document",
            open_folder: "Open Project Folder...",
            open_file: "Open File (.py / .ipynb)...",
            save: "Save",
            save_as: "Save As...",
            export_ipynb: "Export to Jupyter (.ipynb)...",
            export_html: "Export HTML Report...",
            edit: "Edit",
            undo: "Undo",
            redo: "Redo",
            cut: "Cut",
            copy: "Copy",
            paste: "Paste",
            select_all: "Select All",
            view: "View",
            toggle_sidebar: "Toggle Sidebar",
            toggle_terminal: "Toggle Terminal",
            view_code: "Code Only",
            view_both: "Code + Result",
            view_result: "Result Only",
        }
    }
}

/// Builds the native application menu for Runa in the given language (`"en"` default, `"es"`).
pub fn build_app_menu<R: Runtime, M: Manager<R>>(
    manager: &M,
    lang: &str,
) -> tauri::Result<Menu<R>> {
    let s = menu_strings(lang);

    #[cfg(target_os = "macos")]
    let app_menu = SubmenuBuilder::new(manager, "Runa")
        .item(&PredefinedMenuItem::about(manager, Some(s.about), None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(manager, Some(s.hide))?)
        .item(&PredefinedMenuItem::hide_others(manager, Some(s.hide_others))?)
        .item(&PredefinedMenuItem::show_all(manager, Some(s.show_all))?)
        .separator()
        .item(&PredefinedMenuItem::quit(manager, Some(s.quit))?)
        .build()?;

    let new_doc = MenuItemBuilder::with_id("new", s.new_doc)
        .accelerator("CmdOrCtrl+N")
        .build(manager)?;
    let open_folder = MenuItemBuilder::with_id("open_folder", s.open_folder)
        .accelerator("CmdOrCtrl+Shift+O")
        .build(manager)?;
    let open_file = MenuItemBuilder::with_id("open_file", s.open_file)
        .accelerator("CmdOrCtrl+O")
        .build(manager)?;
    let save = MenuItemBuilder::with_id("save", s.save)
        .accelerator("CmdOrCtrl+S")
        .build(manager)?;
    let save_as = MenuItemBuilder::with_id("save_as", s.save_as)
        .accelerator("CmdOrCtrl+Shift+S")
        .build(manager)?;
    let export_ipynb_item =
        MenuItemBuilder::with_id("export_ipynb", s.export_ipynb).build(manager)?;
    let export_html_item =
        MenuItemBuilder::with_id("export_html", s.export_html).build(manager)?;

    let file_menu = SubmenuBuilder::new(manager, s.file)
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

    let edit_menu = SubmenuBuilder::new(manager, s.edit)
        .item(&PredefinedMenuItem::undo(manager, Some(s.undo))?)
        .item(&PredefinedMenuItem::redo(manager, Some(s.redo))?)
        .separator()
        .item(&PredefinedMenuItem::cut(manager, Some(s.cut))?)
        .item(&PredefinedMenuItem::copy(manager, Some(s.copy))?)
        .item(&PredefinedMenuItem::paste(manager, Some(s.paste))?)
        .item(&PredefinedMenuItem::select_all(manager, Some(s.select_all))?)
        .build()?;

    let toggle_sidebar = MenuItemBuilder::with_id("toggle_sidebar", s.toggle_sidebar)
        .accelerator("CmdOrCtrl+B")
        .build(manager)?;
    let toggle_terminal = MenuItemBuilder::with_id("toggle_terminal", s.toggle_terminal)
        .accelerator("Ctrl+`")
        .build(manager)?;
    let view_code = MenuItemBuilder::with_id("view_code", s.view_code).build(manager)?;
    let view_both = MenuItemBuilder::with_id("view_both", s.view_both).build(manager)?;
    let view_result = MenuItemBuilder::with_id("view_result", s.view_result).build(manager)?;

    let view_menu = SubmenuBuilder::new(manager, s.view)
        .item(&toggle_sidebar)
        .item(&toggle_terminal)
        .separator()
        .item(&view_code)
        .item(&view_both)
        .item(&view_result)
        .build()?;

    let builder = MenuBuilder::new(manager);
    #[cfg(target_os = "macos")]
    let builder = builder.item(&app_menu);

    builder
        .item(&file_menu)
        .item(&edit_menu)
        .item(&view_menu)
        .build()
}

/// Installs the default English native menu and wires `menu-action` events to the frontend.
pub fn setup_app_menu<R: Runtime>(app: &App<R>) -> tauri::Result<()> {
    let menu = build_app_menu(app, "en")?;
    app.set_menu(menu)?;
    app.on_menu_event(|app_handle, event| {
        let _ = app_handle.emit("menu-action", event.id().as_ref());
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_strings_defaults_to_english_and_supports_spanish() {
        let en = menu_strings("en");
        assert_eq!(en.file, "File");
        assert_eq!(en.save, "Save");
        assert_eq!(en.view_both, "Code + Result");

        let es = menu_strings("es");
        assert_eq!(es.file, "Archivo");
        assert_eq!(es.save, "Guardar");
        assert_eq!(es.view_both, "Código + Resultado");

        // Unknown language falls back safely to English
        assert_eq!(menu_strings("fr").file, "File");
    }
}
