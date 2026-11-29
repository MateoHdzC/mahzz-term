use std::{
    env, fs,
    io::{Read, Seek, SeekFrom, Write},
    net::TcpStream,
    path::{Path, PathBuf},
    time::Duration,
};

use serde_json::{json, Map, Value};

use crate::control::ruta_control;

const MARCA_CLAUDE: &str = "--hook claude";
const EVENTOS_CLAUDE: &[(&str, bool)] = &[
    ("SessionStart", false),
    ("UserPromptSubmit", false),
    ("PreToolUse", true),
    ("PostToolUse", true),
    ("Notification", false),
    ("Stop", false),
    ("SessionEnd", false),
];
const MAXIMO_MENSAJE: usize = 280;
const COLA_TRANSCRIPCION: u64 = 512 * 1024;

fn recortar(texto: &str, maximo: usize) -> String {
    let limpio = texto.split_whitespace().collect::<Vec<_>>().join(" ");
    if limpio.chars().count() <= maximo {
        return limpio;
    }
    let mut corto: String = limpio.chars().take(maximo - 1).collect();
    corto.push('…');
    corto
}

fn resumen_herramienta(nombre: &str, entrada: &Value) -> String {
    let clave = match nombre {
        "Bash" | "PowerShell" => "command",
        "Edit" | "Write" | "Read" | "MultiEdit" | "NotebookEdit" => "file_path",
        "Grep" | "Glob" => "pattern",
        "WebFetch" => "url",
        "WebSearch" => "query",
        "Task" | "Agent" => "description",
        _ => "",
    };
    let valor = entrada
        .get(clave)
        .and_then(Value::as_str)
        .or_else(|| {
            entrada
                .as_object()
                .and_then(|campos| campos.values().find_map(Value::as_str))
        })
        .unwrap_or("");
    recortar(valor, 120)
}

fn ultimo_mensaje(transcripcion: &Path) -> Option<String> {
    let mut archivo = fs::File::open(transcripcion).ok()?;
    let largo = archivo.metadata().ok()?.len();
    archivo
        .seek(SeekFrom::Start(largo.saturating_sub(COLA_TRANSCRIPCION)))
        .ok()?;
    let mut bytes = Vec::new();
    archivo.read_to_end(&mut bytes).ok()?;
    let texto = String::from_utf8_lossy(&bytes);
    texto.lines().rev().find_map(|linea| {
        let fila: Value = serde_json::from_str(linea).ok()?;
        if fila["type"] != "assistant" {
            return None;
        }
        let partes = fila["message"]["content"].as_array()?;
        let texto: Vec<&str> = partes
            .iter()
            .filter(|parte| parte["type"] == "text")
            .filter_map(|parte| parte["text"].as_str())
            .collect();
        (!texto.is_empty()).then(|| recortar(&texto.join(" "), MAXIMO_MENSAJE))
    })
}

pub(crate) fn evento_claude(entrada: &Value) -> Value {
    let evento = entrada["hook_event_name"].as_str().unwrap_or("");
    let herramienta = entrada["tool_name"].as_str().unwrap_or("");
    let mut datos = json!({
        "agente": "claude",
        "evento": evento,
        "transcripcion": entrada["transcript_path"],
        "carpeta": entrada["cwd"],
    });
    match evento {
        "PreToolUse" | "PostToolUse" => {
            datos["herramienta"] = json!(herramienta);
            datos["detalle"] = json!(resumen_herramienta(herramienta, &entrada["tool_input"]));
        }
        "Notification" => {
            let mensaje = entrada["message"].as_str().unwrap_or("");
            let tipo = entrada["notification_type"].as_str().unwrap_or("");
            let permiso =
                tipo == "permission_prompt" || mensaje.to_lowercase().contains("permission");
            datos["mensaje"] = json!(recortar(mensaje, MAXIMO_MENSAJE));
            datos["permiso"] = json!(permiso);
        }
        "Stop" => {
            let mensaje = entrada["last_assistant_message"]
                .as_str()
                .map(|texto| recortar(texto, MAXIMO_MENSAJE))
                .or_else(|| {
                    entrada["transcript_path"]
                        .as_str()
                        .and_then(|ruta| ultimo_mensaje(Path::new(ruta)))
                });
            datos["mensaje"] = json!(mensaje);
        }
        _ => {}
    }
    datos
}

pub(crate) fn evento_codex(entrada: &Value) -> Option<Value> {
    if entrada["type"] != "agent-turn-complete" {
        return None;
    }
    Some(json!({
        "agente": "codex",
        "evento": "Stop",
        "mensaje": entrada["last-assistant-message"].as_str().map(|texto| recortar(texto, MAXIMO_MENSAJE)),
        "carpeta": entrada["cwd"],
    }))
}

fn enviar(sesion: u64, mut datos: Value) -> Option<()> {
    let control: Value = serde_json::from_str(&fs::read_to_string(ruta_control()?).ok()?).ok()?;
    let puerto = control["puerto"].as_u64()?;
    let clave = control["clave"].as_str()?;
    datos["sesion"] = json!(sesion);
    let cuerpo = json!({ "accion": "agente_evento", "args": datos }).to_string();
    let direccion = format!("127.0.0.1:{puerto}");
    let mut conexion =
        TcpStream::connect_timeout(&direccion.parse().ok()?, Duration::from_secs(2)).ok()?;
    let _ = conexion.set_write_timeout(Some(Duration::from_secs(2)));
    let _ = conexion.set_read_timeout(Some(Duration::from_secs(2)));
    write!(
        conexion,
        "POST /accion HTTP/1.1\r\nHost: {direccion}\r\nAuthorization: Bearer {clave}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{cuerpo}",
        cuerpo.len()
    )
    .ok()?;
    let mut respuesta = [0u8; 256];
    let _ = conexion.read(&mut respuesta);
    Some(())
}

pub fn correr(agente: &str) {
    let Some(sesion) = env::var("MAHZZTERM_SESION")
        .ok()
        .and_then(|valor| valor.parse::<u64>().ok())
    else {
        return;
    };
    let datos = match agente {
        "claude" => {
            let mut texto = String::new();
            if std::io::stdin().read_to_string(&mut texto).is_err() {
                return;
            }
            serde_json::from_str(&texto)
                .ok()
                .map(|entrada| evento_claude(&entrada))
        }
        "codex" => env::args()
            .next_back()
            .and_then(|texto| serde_json::from_str(&texto).ok())
            .and_then(|entrada| evento_codex(&entrada)),
        _ => None,
    };
    if let Some(datos) = datos {
        let _ = enviar(sesion, datos);
    }
}

fn carpeta_usuario() -> Option<PathBuf> {
    env::var_os("USERPROFILE").map(PathBuf::from)
}

fn ruta_ajustes_claude() -> Option<PathBuf> {
    Some(carpeta_usuario()?.join(".claude").join("settings.json"))
}

fn ruta_config_codex() -> Option<PathBuf> {
    Some(carpeta_usuario()?.join(".codex").join("config.toml"))
}

fn ejecutable() -> Result<PathBuf, String> {
    env::current_exe().map_err(|error| error.to_string())
}

fn comando_claude(exe: &Path) -> String {
    format!(
        "\"{}\" {MARCA_CLAUDE}",
        exe.to_string_lossy().replace('\\', "/")
    )
}

fn es_nuestro(grupo: &Value) -> bool {
    grupo["hooks"].as_array().is_some_and(|ganchos| {
        ganchos.iter().any(|gancho| {
            gancho["command"]
                .as_str()
                .is_some_and(|comando| comando.contains(MARCA_CLAUDE))
        })
    })
}

pub(crate) fn con_ganchos_claude(mut ajustes: Value, exe: &Path) -> Value {
    if !ajustes.is_object() {
        ajustes = json!({});
    }
    let comando = comando_claude(exe);
    let ganchos = ajustes
        .as_object_mut()
        .map(|campos| campos.entry("hooks").or_insert_with(|| json!({})));
    let Some(ganchos) = ganchos else {
        return ajustes;
    };
    if !ganchos.is_object() {
        *ganchos = json!({});
    }
    let Some(eventos) = ganchos.as_object_mut() else {
        return ajustes;
    };
    for (evento, con_filtro) in EVENTOS_CLAUDE {
        let lista = eventos.entry(*evento).or_insert_with(|| json!([]));
        if !lista.is_array() {
            *lista = json!([]);
        }
        let Some(grupos) = lista.as_array_mut() else {
            continue;
        };
        grupos.retain(|grupo| !es_nuestro(grupo));
        let mut grupo = Map::new();
        if *con_filtro {
            grupo.insert("matcher".into(), json!("*"));
        }
        grupo.insert(
            "hooks".into(),
            json!([{ "type": "command", "command": comando, "timeout": 5 }]),
        );
        grupos.push(Value::Object(grupo));
    }
    ajustes
}

pub(crate) fn sin_ganchos_claude(mut ajustes: Value) -> Value {
    if let Some(eventos) = ajustes["hooks"].as_object_mut() {
        for lista in eventos.values_mut() {
            if let Some(grupos) = lista.as_array_mut() {
                grupos.retain(|grupo| !es_nuestro(grupo));
            }
        }
        eventos.retain(|_, lista| lista.as_array().is_none_or(|grupos| !grupos.is_empty()));
        if eventos.is_empty() {
            if let Some(campos) = ajustes.as_object_mut() {
                campos.remove("hooks");
            }
        }
    }
    ajustes
}

fn claude_conectado(ajustes: &Value) -> bool {
    ajustes["hooks"]["Stop"]
        .as_array()
        .is_some_and(|grupos| grupos.iter().any(es_nuestro))
}

fn leer_json(ruta: &Path) -> Result<Value, String> {
    match fs::read_to_string(ruta) {
        Ok(texto) if texto.trim().is_empty() => Ok(json!({})),
        Ok(texto) => serde_json::from_str(&texto)
            .map_err(|_| format!("No pude leer {} porque no es JSON válido", ruta.display())),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(json!({})),
        Err(error) => Err(error.to_string()),
    }
}

fn guardar(ruta: &Path, contenido: &str) -> Result<(), String> {
    if let Some(carpeta) = ruta.parent() {
        fs::create_dir_all(carpeta).map_err(|error| error.to_string())?;
    }
    if ruta.exists() {
        let respaldo = ruta.with_extension(format!(
            "{}.antes-de-mahzzterm",
            ruta.extension()
                .and_then(|valor| valor.to_str())
                .unwrap_or("bak")
        ));
        if !respaldo.exists() {
            fs::copy(ruta, &respaldo).map_err(|error| error.to_string())?;
        }
    }
    crate::datos::escribir_bytes_seguro(ruta, contenido.as_bytes())
}

fn linea_notify_codex(exe: &Path) -> String {
    let ruta = exe.to_string_lossy().replace('\\', "\\\\");
    format!("notify = [\"{ruta}\", \"--hook\", \"codex\"]")
}

fn notify_actual(texto: &str) -> Option<&str> {
    texto
        .lines()
        .take_while(|linea| !linea.trim_start().starts_with('['))
        .find(|linea| {
            let linea = linea.trim_start();
            linea.starts_with("notify") && linea[6..].trim_start().starts_with('=')
        })
}

pub(crate) fn con_notify_codex(texto: &str, exe: &Path) -> Result<String, String> {
    let nueva = linea_notify_codex(exe);
    match notify_actual(texto) {
        Some(linea) if linea.contains("--hook") => Ok(texto.replacen(linea, &nueva, 1)),
        Some(_) => {
            Err("Codex ya tiene otro programa en «notify». Para no pisarlo, no lo toqué.".into())
        }
        None => Ok(format!("{nueva}\n{texto}")),
    }
}

pub(crate) fn sin_notify_codex(texto: &str) -> String {
    match notify_actual(texto) {
        Some(linea) if linea.contains("--hook") => {
            let sin = texto.replacen(&format!("{linea}\n"), "", 1);
            if sin.len() == texto.len() {
                texto.replacen(linea, "", 1)
            } else {
                sin
            }
        }
        _ => texto.to_string(),
    }
}

#[tauri::command]
pub fn estado_ganchos() -> Value {
    let claude = ruta_ajustes_claude()
        .and_then(|ruta| leer_json(&ruta).ok())
        .is_some_and(|ajustes| claude_conectado(&ajustes));
    let codex = ruta_config_codex()
        .and_then(|ruta| fs::read_to_string(ruta).ok())
        .map(|texto| match notify_actual(&texto) {
            Some(linea) if linea.contains("--hook") => "conectado",
            Some(_) => "ocupado",
            None => "no",
        })
        .unwrap_or("no");
    json!({ "claude": claude, "codex": codex })
}

#[tauri::command]
pub fn conectar_ganchos(agente: String, conectar: bool) -> Result<Value, String> {
    let exe = ejecutable()?;
    match agente.as_str() {
        "claude" => {
            let ruta = ruta_ajustes_claude().ok_or("No encontré tu carpeta de usuario")?;
            let ajustes = leer_json(&ruta)?;
            let nuevos = if conectar {
                con_ganchos_claude(ajustes, &exe)
            } else {
                sin_ganchos_claude(ajustes)
            };
            let texto = serde_json::to_string_pretty(&nuevos).map_err(|error| error.to_string())?;
            guardar(&ruta, &format!("{texto}\n"))?;
        }
        "codex" => {
            let ruta = ruta_config_codex().ok_or("No encontré tu carpeta de usuario")?;
            let texto = fs::read_to_string(&ruta).unwrap_or_default();
            let nuevo = if conectar {
                con_notify_codex(&texto, &exe)?
            } else {
                sin_notify_codex(&texto)
            };
            guardar(&ruta, &nuevo)?;
        }
        _ => return Err("Agente desconocido".into()),
    }
    Ok(estado_ganchos())
}

fn precios(modelo: &str) -> Option<(f64, f64, f64)> {
    let tabla: &[(&str, (f64, f64, f64))] = &[
        ("fable-5-2", (8.0, 40.0, 0.20)),
        ("mythos-5-2", (8.0, 40.0, 0.20)),
        ("fable", (10.0, 50.0, 1.0)),
        ("mythos", (10.0, 50.0, 1.0)),
        ("opus-5-5", (4.0, 20.0, 0.20)),
        ("opus", (5.0, 25.0, 0.50)),
        ("sonnet-5-5", (2.0, 10.0, 0.10)),
        ("sonnet-5", (2.0, 10.0, 0.20)),
        ("sonnet", (3.0, 15.0, 0.30)),
        ("haiku-5-5", (0.10, 0.50, 0.01)),
        ("haiku", (1.0, 5.0, 0.10)),
    ];
    tabla
        .iter()
        .find(|(clave, _)| modelo.contains(clave))
        .map(|(_, precio)| *precio)
}

pub(crate) fn consumo_de(texto: &str) -> Value {
    let mut mensajes: std::collections::HashMap<String, Value> = std::collections::HashMap::new();
    let mut sin_id = Vec::new();
    for linea in texto.lines() {
        let Ok(fila) = serde_json::from_str::<Value>(linea) else {
            continue;
        };
        if fila["type"] != "assistant" || !fila["message"]["usage"].is_object() {
            continue;
        }
        match fila["message"]["id"].as_str() {
            Some(id) => {
                mensajes.insert(id.to_string(), fila["message"].clone());
            }
            None => sin_id.push(fila["message"].clone()),
        }
    }
    let (mut entrada, mut salida, mut escritura, mut lectura, mut costo) =
        (0u64, 0u64, 0u64, 0u64, 0f64);
    let mut con_precio = true;
    let mut modelo = String::new();
    for mensaje in mensajes.values().chain(sin_id.iter()) {
        let uso = &mensaje["usage"];
        let campo = |nombre: &str| uso[nombre].as_u64().unwrap_or(0);
        let (e, s, w, r) = (
            campo("input_tokens"),
            campo("output_tokens"),
            campo("cache_creation_input_tokens"),
            campo("cache_read_input_tokens"),
        );
        entrada += e;
        salida += s;
        escritura += w;
        lectura += r;
        let nombre = mensaje["model"].as_str().unwrap_or("");
        if !nombre.is_empty() && !nombre.starts_with('<') {
            modelo = nombre.to_string();
        }
        match precios(nombre) {
            Some((pe, ps, pl)) => {
                costo += (e as f64 * pe + s as f64 * ps + w as f64 * pe * 1.25 + r as f64 * pl)
                    / 1_000_000.0;
            }
            None if e + s + w + r > 0 => con_precio = false,
            None => {}
        }
    }
    json!({
        "entrada": entrada,
        "salida": salida,
        "cacheEscritura": escritura,
        "cacheLectura": lectura,
        "total": entrada + salida + escritura + lectura,
        "modelo": modelo,
        "costo": con_precio.then_some((costo * 10_000.0).round() / 10_000.0),
    })
}

#[tauri::command]
pub async fn consumo_claude(transcripcion: String) -> Result<Value, String> {
    let ruta = PathBuf::from(&transcripcion);
    let dentro = carpeta_usuario()
        .map(|base| base.join(".claude").join("projects"))
        .is_some_and(|base| ruta.starts_with(base));
    if !dentro || ruta.extension().and_then(|valor| valor.to_str()) != Some("jsonl") {
        return Err("Esa transcripción no es de Claude Code".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let texto = fs::read_to_string(&ruta).map_err(|error| error.to_string())?;
        Ok(consumo_de(&texto))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    #[test]
    fn consumo_suma_sin_duplicar_y_estima_costo() {
        let texto = concat!(
            "{\"type\":\"user\",\"message\":{\"content\":\"hola\"}}\n",
            "{\"type\":\"assistant\",\"message\":{\"id\":\"m1\",\"model\":\"claude-opus-5-5\",\"usage\":{\"input_tokens\":1000,\"output_tokens\":500,\"cache_creation_input_tokens\":2000,\"cache_read_input_tokens\":10000}}}\n",
            "{\"type\":\"assistant\",\"message\":{\"id\":\"m1\",\"model\":\"claude-opus-5-5\",\"usage\":{\"input_tokens\":1000,\"output_tokens\":500,\"cache_creation_input_tokens\":2000,\"cache_read_input_tokens\":10000}}}\n",
            "{\"type\":\"assistant\",\"message\":{\"id\":\"m2\",\"model\":\"claude-opus-5-5\",\"usage\":{\"input_tokens\":100,\"output_tokens\":50}}}\n",
        );
        let consumo = consumo_de(texto);
        assert_eq!(consumo["entrada"], 1100);
        assert_eq!(consumo["salida"], 550);
        assert_eq!(consumo["total"], 1100 + 550 + 2000 + 10000);
        assert_eq!(consumo["modelo"], "claude-opus-5-5");
        let esperado = (1100.0 * 4.0 + 550.0 * 20.0 + 2000.0 * 5.0 + 10000.0 * 0.2) / 1_000_000.0;
        assert!((consumo["costo"].as_f64().unwrap() - esperado).abs() < 0.0001);
        assert!(consumo_de("{\"type\":\"assistant\",\"message\":{\"model\":\"otro\",\"usage\":{\"input_tokens\":5}}}")["costo"].is_null());
    }

    use super::*;

    fn exe() -> PathBuf {
        PathBuf::from(r"C:\Apps\MahzzTerm\MahzzTerm.exe")
    }

    #[test]
    fn conectar_claude_respeta_ganchos_ajenos_y_es_idempotente() {
        let ajenos = json!({
            "model": "opus",
            "hooks": { "PreToolUse": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "mi-guardia" }] }] }
        });
        let una = con_ganchos_claude(ajenos, &exe());
        let dos = con_ganchos_claude(una.clone(), &exe());
        assert_eq!(una, dos);
        assert_eq!(una["model"], "opus");
        let pre = una["hooks"]["PreToolUse"].as_array().unwrap();
        assert_eq!(pre.len(), 2);
        assert_eq!(pre[0]["hooks"][0]["command"], "mi-guardia");
        assert_eq!(
            pre[1]["hooks"][0]["command"],
            "\"C:/Apps/MahzzTerm/MahzzTerm.exe\" --hook claude"
        );
        assert!(una["hooks"]["Stop"][0].get("matcher").is_none());
        assert!(claude_conectado(&una));

        let quitado = sin_ganchos_claude(una);
        assert!(!claude_conectado(&quitado));
        assert_eq!(quitado["hooks"]["PreToolUse"].as_array().unwrap().len(), 1);
        assert!(quitado["hooks"].get("Stop").is_none());
    }

    #[test]
    fn quitar_claude_sin_otros_ganchos_borra_la_clave() {
        let quitado = sin_ganchos_claude(con_ganchos_claude(json!({}), &exe()));
        assert_eq!(quitado, json!({}));
    }

    #[test]
    fn codex_no_pisa_un_notify_ajeno() {
        let base = "model = \"gpt-5\"\n\n[mcp_servers.x]\ncommand = \"y\"\n";
        let conectado = con_notify_codex(base, &exe()).unwrap();
        assert!(conectado.starts_with(
            "notify = [\"C:\\\\Apps\\\\MahzzTerm\\\\MahzzTerm.exe\", \"--hook\", \"codex\"]\n"
        ));
        assert_eq!(con_notify_codex(&conectado, &exe()).unwrap(), conectado);
        assert_eq!(sin_notify_codex(&conectado), base);
        assert!(con_notify_codex("notify = [\"otro\"]\n", &exe()).is_err());
    }

    #[test]
    fn eventos_de_claude() {
        let pre = evento_claude(&json!({
            "hook_event_name": "PreToolUse", "tool_name": "Bash",
            "tool_input": { "command": "npm install\n  --save" }, "cwd": "C:\\p"
        }));
        assert_eq!(pre["detalle"], "npm install --save");
        let aviso = evento_claude(&json!({
            "hook_event_name": "Notification", "message": "Claude needs your permission to use Bash"
        }));
        assert_eq!(aviso["permiso"], true);
        let espera = evento_claude(&json!({
            "hook_event_name": "Notification", "message": "Claude is waiting for your input"
        }));
        assert_eq!(espera["permiso"], false);
        let codex = evento_codex(
            &json!({ "type": "agent-turn-complete", "last-assistant-message": "Listo" }),
        )
        .unwrap();
        assert_eq!(codex["mensaje"], "Listo");
        assert!(evento_codex(&json!({ "type": "otro" })).is_none());
    }

    #[test]
    fn ultimo_mensaje_lee_la_transcripcion() {
        let ruta =
            env::temp_dir().join(format!("mahzz-transcripcion-{}.jsonl", std::process::id()));
        fs::write(
            &ruta,
            concat!(
                "{\"type\":\"user\",\"message\":{\"content\":\"hola\"}}\n",
                "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"Arreglé el login.\"},{\"type\":\"tool_use\"}]}}\n",
                "{\"type\":\"system\"}\n"
            ),
        )
        .unwrap();
        assert_eq!(ultimo_mensaje(&ruta).as_deref(), Some("Arreglé el login."));
        let _ = fs::remove_file(ruta);
    }
}
