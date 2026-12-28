use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};

use crate::{
    datos::{carpeta_datos, escribir_seguro},
    google::{aleatorio, correo_cuenta},
};

const SEGUNDOS_POR_HORA: u64 = 3600;

#[derive(Default)]
pub struct Actividad(Mutex<()>);

fn ruta_actividad(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let Some(correo) = correo_cuenta(app) else {
        return Ok(None);
    };
    let carpeta = carpeta_datos(app)?.join("actividad");
    fs::create_dir_all(&carpeta).map_err(|error| error.to_string())?;
    let huella: String = Sha256::digest(correo.trim().to_lowercase().as_bytes())
        .iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(Some(carpeta.join(format!("{huella}.json"))))
}

fn leer(ruta: &Path) -> Result<Value, String> {
    let guardada = fs::read_to_string(ruta)
        .ok()
        .and_then(|texto| serde_json::from_str::<Value>(&texto).ok())
        .filter(|datos| datos["propio"].is_string() && datos["dispositivos"].is_object());
    match guardada {
        Some(datos) => Ok(datos),
        None => Ok(json!({ "propio": aleatorio()?, "epoca": 0, "dispositivos": {} })),
    }
}

fn dia_valido(dia: &str) -> bool {
    dia.len() == 10
        && dia.bytes().enumerate().all(|(indice, byte)| match indice {
            4 | 7 => byte == b'-',
            _ => byte.is_ascii_digit(),
        })
}

fn entero(valor: &Value) -> u64 {
    valor.as_u64().unwrap_or(0)
}

fn sumar(datos: &mut Value, dia: &str, hora: u8, segundos: u64, comandos: u64, errores: u64) {
    let propio = datos["propio"].as_str().unwrap_or_default().to_string();
    let registro = &mut datos["dispositivos"][propio][dia];
    if segundos > 0 {
        let actual = &mut registro["horas"][hora.to_string()];
        *actual = json!((entero(actual) + segundos).min(SEGUNDOS_POR_HORA));
    }
    for (clave, cantidad) in [("comandos", comandos), ("errores", errores)] {
        if cantidad > 0 {
            registro[clave] = json!(entero(&registro[clave]) + cantidad);
        }
    }
}

fn quedarse_con_mayor(destino: &mut Value, remoto: &Value, tope: u64) {
    let mayor = entero(remoto).min(tope);
    if mayor > entero(destino) {
        *destino = json!(mayor);
    }
}

fn fusionar(local: &mut Value, remota: &Value) {
    let (epoca_local, epoca_remota) = (entero(&local["epoca"]), entero(&remota["epoca"]));
    if epoca_remota < epoca_local {
        return;
    }
    if epoca_remota > epoca_local {
        local["epoca"] = json!(epoca_remota);
        local["dispositivos"] = json!({});
    }
    let vacio = Map::new();
    for (dispositivo, dias) in remota["dispositivos"].as_object().unwrap_or(&vacio) {
        for (dia, registro) in dias.as_object().unwrap_or(&vacio) {
            if !dia_valido(dia) || !registro.is_object() {
                continue;
            }
            let destino = &mut local["dispositivos"][dispositivo][dia];
            for (hora, segundos) in registro["horas"].as_object().unwrap_or(&vacio) {
                if hora.parse::<u8>().is_ok_and(|hora| hora < 24) {
                    quedarse_con_mayor(&mut destino["horas"][hora], segundos, SEGUNDOS_POR_HORA);
                }
            }
            for clave in ["comandos", "errores"] {
                if registro[clave].is_u64() {
                    quedarse_con_mayor(&mut destino[clave], &registro[clave], u64::MAX);
                }
            }
        }
    }
}

fn modificar(
    app: &AppHandle,
    actividad: &Actividad,
    cambio: impl FnOnce(&mut Value),
) -> Result<(), String> {
    let _cerrojo = actividad.0.lock().map_err(|error| error.to_string())?;
    let Some(ruta) = ruta_actividad(app)? else {
        return Ok(());
    };
    let mut datos = leer(&ruta)?;
    cambio(&mut datos);
    escribir_seguro(&ruta, &datos.to_string())
}

#[tauri::command]
pub fn leer_actividad(
    app: AppHandle,
    actividad: State<'_, Actividad>,
) -> Result<Option<Value>, String> {
    let _cerrojo = actividad.0.lock().map_err(|error| error.to_string())?;
    let Some(ruta) = ruta_actividad(&app)? else {
        return Ok(None);
    };
    let datos = leer(&ruta)?;
    Ok(Some(
        json!({ "epoca": datos["epoca"], "dispositivos": datos["dispositivos"] }),
    ))
}

#[tauri::command]
pub fn sumar_actividad(
    app: AppHandle,
    actividad: State<'_, Actividad>,
    dia: String,
    hora: u8,
    segundos: u64,
    comandos: u64,
    errores: u64,
) -> Result<(), String> {
    if !dia_valido(&dia) || hora > 23 {
        return Err("Día u hora inválidos".to_string());
    }
    modificar(&app, &actividad, |datos| {
        sumar(datos, &dia, hora, segundos, comandos, errores)
    })
}

#[tauri::command]
pub fn fusionar_actividad(
    app: AppHandle,
    actividad: State<'_, Actividad>,
    remota: Value,
) -> Result<(), String> {
    modificar(&app, &actividad, |datos| fusionar(datos, &remota))
}

#[tauri::command]
pub fn borrar_actividad(
    app: AppHandle,
    actividad: State<'_, Actividad>,
    epoca: u64,
) -> Result<(), String> {
    modificar(&app, &actividad, |datos| {
        datos["epoca"] = json!(epoca.max(entero(&datos["epoca"]) + 1));
        datos["dispositivos"] = json!({});
    })
}

#[cfg(test)]
mod tests {
    use super::{dia_valido, fusionar, sumar};
    use serde_json::{json, Value};

    fn vacia(propio: &str) -> Value {
        json!({ "propio": propio, "epoca": 0, "dispositivos": {} })
    }

    #[test]
    fn suma_en_su_hora_sin_pasar_de_una_hora() {
        let mut datos = vacia("a");
        sumar(&mut datos, "2026-12-26", 9, 1800, 2, 1);
        sumar(&mut datos, "2026-12-26", 9, 3000, 1, 0);
        sumar(&mut datos, "2026-12-26", 10, 60, 0, 0);
        assert_eq!(
            datos["dispositivos"]["a"]["2026-12-26"],
            json!({ "horas": { "9": 3600, "10": 60 }, "comandos": 3, "errores": 1 })
        );
    }

    #[test]
    fn fusionar_junta_equipos_y_repetirlo_no_duplica() {
        let mut laptop = vacia("a");
        sumar(&mut laptop, "2026-12-26", 9, 600, 5, 0);
        let mut mac = vacia("b");
        sumar(&mut mac, "2026-12-26", 9, 300, 2, 1);

        fusionar(&mut laptop, &mac);
        let una_vez = laptop.clone();
        fusionar(&mut laptop, &mac);
        assert_eq!(laptop, una_vez);
        assert_eq!(
            laptop["dispositivos"]["a"]["2026-12-26"]["horas"]["9"],
            json!(600)
        );
        assert_eq!(
            laptop["dispositivos"]["b"]["2026-12-26"]["comandos"],
            json!(2)
        );

        let atrasada = laptop.clone();
        sumar(&mut laptop, "2026-12-26", 9, 100, 0, 0);
        fusionar(&mut laptop, &atrasada);
        assert_eq!(
            laptop["dispositivos"]["a"]["2026-12-26"]["horas"]["9"],
            json!(700)
        );
    }

    #[test]
    fn lo_borrado_no_vuelve_desde_otro_equipo() {
        let mut vieja = vacia("b");
        sumar(&mut vieja, "2026-12-25", 20, 600, 1, 0);
        let mut borrada = vacia("a");
        borrada["epoca"] = json!(10);
        fusionar(&mut borrada, &vieja);
        assert_eq!(borrada["dispositivos"], json!({}));

        fusionar(&mut vieja, &borrada);
        assert_eq!(vieja["dispositivos"], json!({}));
        assert_eq!(vieja["epoca"], json!(10));
        assert_eq!(vieja["propio"], json!("b"));
    }

    #[test]
    fn ignora_datos_remotos_rotos() {
        let mut datos = vacia("a");
        fusionar(
            &mut datos,
            &json!({ "epoca": 0, "dispositivos": { "b": {
                "hoy": { "comandos": 4 },
                "2026-12-26": { "horas": { "99": 50, "8": 99999, "7": "x" }, "comandos": -3 },
                "2026-12-27": 5
            } } }),
        );
        assert_eq!(datos["dispositivos"]["b"].as_object().unwrap().len(), 1);
        let horas = &datos["dispositivos"]["b"]["2026-12-26"]["horas"];
        assert_eq!(horas["8"], json!(3600));
        assert!(horas.get("99").is_none());
        fusionar(&mut datos, &json!("nada"));
        assert!(dia_valido("2026-12-26"));
        assert!(!dia_valido("2026/12/26"));
    }
}
