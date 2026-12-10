use crate::datos::carpeta_datos;
use percent_encoding::percent_decode_str;
use serde_json::Value;
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::http::{Request, Response, StatusCode};
use tauri::{AppHandle, UriSchemeContext, Wry};

pub(crate) const PROTOCOLO: &str = "mahzz-paquete";
const TIPOS: &[&str] = &["layouts"];
const TOPE_MANIFIESTO: u64 = 256 * 1024;

pub(crate) fn carpeta_tipo(app: &AppHandle, tipo: &str) -> Result<PathBuf, String> {
    let carpeta = carpeta_datos(app)?.join(tipo);
    fs::create_dir_all(&carpeta).map_err(|error| error.to_string())?;
    Ok(carpeta)
}

pub(crate) fn id_valido(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
}

fn tipo_contenido(ruta: &Path) -> Option<&'static str> {
    let extension = ruta.extension()?.to_str()?.to_ascii_lowercase();
    Some(match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        _ => return None,
    })
}

pub(crate) fn ruta_relativa(ruta_uri: &str) -> Option<PathBuf> {
    let decodificada = percent_decode_str(ruta_uri).decode_utf8().ok()?;
    let mut partes = decodificada.trim_start_matches('/').split('/');
    let tipo = partes.next()?;
    if !TIPOS.contains(&tipo) {
        return None;
    }
    let id = partes.next()?;
    if !id_valido(id) {
        return None;
    }
    let mut ruta = PathBuf::from(tipo).join(id);
    let mut alguna = false;
    for parte in partes {
        if parte.is_empty()
            || parte == "."
            || parte == ".."
            || parte.contains(['\\', ':', '\0'])
            || parte.starts_with('.')
        {
            return None;
        }
        ruta.push(parte);
        alguna = true;
    }
    alguna.then_some(ruta)
}

fn resolver(base: &Path, ruta_uri: &str) -> Option<(PathBuf, &'static str)> {
    let relativa = ruta_relativa(ruta_uri)?;
    let tipo = tipo_contenido(&relativa)?;
    let raiz = base.canonicalize().ok()?;
    let real = base.join(&relativa).canonicalize().ok()?;
    let paquete = raiz.join(relativa.iter().take(2).collect::<PathBuf>());
    (real.starts_with(&paquete) && real.is_file()).then_some((real, tipo))
}

fn no_existe() -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(StatusCode::NOT_FOUND)
        .body(Cow::Borrowed(&[][..]))
        .unwrap_or_default()
}

pub(crate) fn servir(
    contexto: UriSchemeContext<'_, Wry>,
    pedido: Request<Vec<u8>>,
) -> Response<Cow<'static, [u8]>> {
    let Ok(base) = carpeta_datos(contexto.app_handle()) else {
        return no_existe();
    };
    let Some((ruta, tipo)) = resolver(&base, pedido.uri().path()) else {
        return no_existe();
    };
    match fs::read(&ruta) {
        Ok(bytes) => Response::builder()
            .header("Content-Type", tipo)
            .header("Cache-Control", "no-cache")
            .header("X-Content-Type-Options", "nosniff")
            .header("Access-Control-Allow-Origin", "*")
            .body(Cow::Owned(bytes))
            .unwrap_or_else(|_| no_existe()),
        Err(_) => no_existe(),
    }
}

fn leer_manifiesto(carpeta: &Path, archivo: &str) -> Option<Value> {
    let ruta = carpeta.join(archivo);
    if fs::metadata(&ruta).ok()?.len() > TOPE_MANIFIESTO {
        return None;
    }
    let mut valor: Value = serde_json::from_str(&fs::read_to_string(ruta).ok()?).ok()?;
    let objeto = valor.as_object_mut()?;
    objeto.get("nombre")?.as_str()?;
    let id = carpeta.file_name()?.to_str()?.to_string();
    objeto.insert("id".into(), Value::String(id));
    Some(valor)
}

#[tauri::command]
pub fn listar_layouts(app: AppHandle) -> Result<Vec<Value>, String> {
    let carpeta = carpeta_tipo(&app, "layouts")?;
    let mut lista: Vec<Value> = fs::read_dir(carpeta)
        .map_err(|error| error.to_string())?
        .flatten()
        .filter(|entrada| entrada.path().is_dir())
        .filter(|entrada| entrada.file_name().to_str().is_some_and(id_valido))
        .filter_map(|entrada| leer_manifiesto(&entrada.path(), "layout.json"))
        .collect();
    lista.sort_by(|a, b| a["nombre"].as_str().cmp(&b["nombre"].as_str()));
    Ok(lista)
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn acepta_rutas_de_paquete() {
        assert_eq!(
            ruta_relativa("/layouts/campamento/img/fondo.png"),
            Some(PathBuf::from("layouts/campamento/img/fondo.png"))
        );
        assert_eq!(
            ruta_relativa("/layouts/mi-layout/a%20b.css"),
            Some(PathBuf::from("layouts/mi-layout/a b.css"))
        );
    }

    #[test]
    fn rechaza_rutas_peligrosas() {
        for ruta in [
            "/layouts/campamento/../../ajustes.json",
            "/layouts/campamento/%2e%2e/x.png",
            "/layouts/../temas/x.json",
            "/layouts/campamento/C:/Windows/x.png",
            "/layouts/campamento/a%5Cb.png",
            "/layouts/campamento/.oculto.png",
            "/layouts/campamento//x.png",
            "/layouts/campamento",
            "/mods/x/main.js",
            "/layouts/Mayus/x.png",
            "/",
        ] {
            assert_eq!(ruta_relativa(ruta), None, "{ruta}");
        }
    }

    #[test]
    fn resuelve_solo_archivos_permitidos_dentro_del_paquete() {
        let base = std::env::temp_dir().join(format!("mahzz-paquetes-{}", std::process::id()));
        let paquete = base.join("layouts").join("prueba");
        fs::create_dir_all(&paquete).unwrap();
        fs::write(paquete.join("estilo.css"), "a{}").unwrap();
        fs::write(paquete.join("script.js"), "x").unwrap();
        fs::write(base.join("ajustes.json"), "{}").unwrap();
        assert!(resolver(&base, "/layouts/prueba/estilo.css").is_some());
        assert!(resolver(&base, "/layouts/prueba/script.js").is_none());
        assert!(resolver(&base, "/layouts/prueba/no-existe.css").is_none());
        assert!(resolver(&base, "/layouts/prueba/../../ajustes.json").is_none());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn lee_manifiestos_validos() {
        let base = std::env::temp_dir().join(format!("mahzz-manifiesto-{}", std::process::id()));
        let paquete = base.join("bueno");
        fs::create_dir_all(&paquete).unwrap();
        fs::write(paquete.join("layout.json"), r#"{"nombre":"Bueno"}"#).unwrap();
        let leido = leer_manifiesto(&paquete, "layout.json").unwrap();
        assert_eq!(leido["id"], "bueno");
        fs::write(paquete.join("layout.json"), r#"{"sin":"nombre"}"#).unwrap();
        assert!(leer_manifiesto(&paquete, "layout.json").is_none());
        fs::remove_dir_all(&base).unwrap();
    }
}
