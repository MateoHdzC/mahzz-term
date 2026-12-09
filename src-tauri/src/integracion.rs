use std::{env, path::PathBuf, sync::Mutex};

use serde_json::{json, Value};
use tauri::{async_runtime::spawn_blocking, State};

pub fn quitar() {
    #[cfg(windows)]
    crate::sistema::registro::quitar();
}

#[cfg(windows)]
fn aplicar(activar: bool, etiqueta: &str, etiqueta_ventana: &str) -> Result<bool, String> {
    crate::sistema::registro::aplicar(activar, etiqueta, etiqueta_ventana)
}

#[cfg(not(windows))]
fn aplicar(_activar: bool, _etiqueta: &str, _etiqueta_ventana: &str) -> Result<bool, String> {
    Ok(false)
}

#[tauri::command]
pub async fn integracion_windows(
    activar: bool,
    etiqueta: String,
    etiqueta_ventana: String,
) -> Result<bool, String> {
    spawn_blocking(move || aplicar(activar, &etiqueta, &etiqueta_ventana))
        .await
        .map_err(|error| error.to_string())?
}

#[derive(Default)]
pub struct PedidoInicial(pub Mutex<Option<Value>>);

fn normalizar(ruta: &str) -> Option<PathBuf> {
    let mut texto = ruta.trim().trim_matches('"').to_string();
    if cfg!(windows) && texto.ends_with(':') {
        texto.push('\\');
    }
    let ruta = PathBuf::from(texto);
    let ruta = if ruta.is_absolute() {
        ruta
    } else {
        env::current_dir().ok()?.join(ruta)
    };
    ruta.exists().then_some(ruta)
}

pub fn leer_pedido(argumentos: impl IntoIterator<Item = String>) -> Option<Value> {
    let mut argumentos = argumentos.into_iter().skip(1);
    while let Some(argumento) = argumentos.next() {
        let ventana_nueva = argumento == "--ventana-nueva";
        let ruta = match argumento.as_str() {
            "--carpeta" | "--abrir" | "--ventana-nueva" => argumentos.next()?,
            otro if otro.starts_with("--") => continue,
            _ => argumento,
        };
        let ruta = normalizar(&ruta)?;
        let texto = ruta.to_string_lossy().into_owned();
        return Some(if ruta.is_dir() {
            json!({ "carpeta": texto, "ventanaNueva": ventana_nueva })
        } else {
            json!({ "archivo": texto })
        });
    }
    None
}

#[tauri::command]
pub fn tomar_pedido_windows(pedido: State<'_, PedidoInicial>) -> Option<Value> {
    pedido
        .0
        .lock()
        .ok()
        .and_then(|mut guardado| guardado.take())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    fn pedir(argumentos: &[&str]) -> Option<Value> {
        leer_pedido(argumentos.iter().map(|texto| texto.to_string()))
    }

    #[test]
    fn entiende_carpetas_archivos_y_discos() {
        let carpeta = env::temp_dir();
        let archivo = carpeta.join("mahzzterm-prueba-pedido.md");
        std::fs::write(&archivo, "# hola").unwrap();
        let texto_carpeta = carpeta.to_string_lossy().into_owned();
        let texto_archivo = archivo.to_string_lossy().into_owned();

        assert_eq!(
            pedir(&["exe", "--carpeta", &texto_carpeta]).unwrap()["carpeta"],
            texto_carpeta.as_str()
        );
        assert_eq!(
            pedir(&["exe", "--carpeta", &texto_carpeta]).unwrap()["ventanaNueva"],
            false
        );
        let nueva = pedir(&["exe", "--ventana-nueva", &texto_carpeta]).unwrap();
        assert_eq!(nueva["carpeta"], texto_carpeta.as_str());
        assert_eq!(nueva["ventanaNueva"], true);
        assert_eq!(
            pedir(&["exe", "--abrir", &texto_archivo]).unwrap()["archivo"],
            texto_archivo.as_str()
        );
        assert_eq!(
            pedir(&["exe", &texto_archivo]).unwrap()["archivo"],
            texto_archivo.as_str()
        );
        #[cfg(windows)]
        assert_eq!(
            pedir(&["exe", "--carpeta", "C:\""]).unwrap()["carpeta"],
            "C:\\"
        );
        assert!(pedir(&["exe", "--carpeta", r"C:\no\existe\nada"]).is_none());
        assert!(pedir(&["exe"]).is_none());
        assert!(pedir(&["exe", "--algo"]).is_none());
        std::fs::remove_file(archivo).unwrap();
    }
}
