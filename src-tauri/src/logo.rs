use tauri::{async_runtime::spawn_blocking, image::Image, AppHandle, Manager};

pub(crate) fn bytes_del_logo(logo: &str) -> &'static [u8] {
    match logo {
        "azul" => include_bytes!("../../public/logos/azul.png"),
        "oceano" => include_bytes!("../../public/logos/oceano.png"),
        "esmeralda" => include_bytes!("../../public/logos/esmeralda.png"),
        "hielo" => include_bytes!("../../public/logos/hielo.png"),
        "aurora" => include_bytes!("../../public/logos/aurora.png"),
        _ => include_bytes!("../icons/128x128@2x.png"),
    }
}

#[cfg(windows)]
use crate::sistema::accesos::{actualizar_icono, reiniciar_explorador as reiniciar};

#[cfg(not(windows))]
fn actualizar_icono(_app: &AppHandle, _logo: &str) -> Result<bool, String> {
    Ok(false)
}

#[cfg(not(windows))]
fn reiniciar() -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn aplicar_logo(app: AppHandle, logo: String) -> Result<bool, String> {
    for ventana in app.webview_windows().values() {
        let imagen = Image::from_bytes(bytes_del_logo(&logo)).map_err(|error| error.to_string())?;
        ventana
            .set_icon(imagen)
            .map_err(|error| error.to_string())?;
    }
    spawn_blocking(move || actualizar_icono(&app, &logo))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn reiniciar_explorador() -> Result<(), String> {
    spawn_blocking(reiniciar)
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn todos_los_logos_son_png_validos() {
        for logo in ["clasico", "azul", "oceano", "esmeralda", "hielo", "aurora"] {
            let imagen = Image::from_bytes(bytes_del_logo(logo)).expect(logo);
            assert_eq!((imagen.width(), imagen.height()), (256, 256), "{logo}");
        }
    }

    #[test]
    fn un_logo_desconocido_usa_el_clasico() {
        assert_eq!(bytes_del_logo("no existe"), bytes_del_logo("clasico"));
    }
}
