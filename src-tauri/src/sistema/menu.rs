use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    App, Manager,
};

const SALIR: &str = "salir";

pub fn preparar_menu(app: &App) -> tauri::Result<()> {
    let salir = MenuItemBuilder::with_id(SALIR, "Quit MahzzTerm")
        .accelerator("Cmd+Q")
        .build(app)?;
    let aplicacion = SubmenuBuilder::new(app, "MahzzTerm")
        .about(None)
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(&salir)
        .build()?;
    let edicion = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let ventana = SubmenuBuilder::new(app, "Window")
        .minimize()
        .fullscreen()
        .build()?;
    let menu = MenuBuilder::new(app)
        .items(&[&aplicacion, &edicion, &ventana])
        .build()?;
    app.set_menu(menu)?;
    app.on_menu_event(|app, evento| {
        if evento.id() == SALIR {
            for ventana in app.webview_windows().values() {
                let _ = ventana.close();
            }
        }
    });
    Ok(())
}
