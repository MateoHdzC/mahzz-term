use crate::paquetes::{carpeta_tipo, id_valido};
use serde_json::{json, Value};
use std::fs;
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const TOPE_TOTAL: u64 = 20 * 1024 * 1024;
const TOPE_ARCHIVO: u64 = 10 * 1024 * 1024;
const TOPE_MANIFIESTO: u64 = 256 * 1024;
const TOPE_ARCHIVOS: usize = 500;
const EXTENSIONES_LAYOUT: &[&str] = &[
    "json", "css", "png", "jpg", "jpeg", "webp", "gif", "svg", "woff2", "woff", "ttf", "otf",
    "txt", "md",
];
const IGNORADOS: &[&str] = &["__MACOSX", ".DS_Store", "Thumbs.db", "desktop.ini"];

#[derive(Debug)]
struct Paquete {
    id: String,
    manifiesto: Value,
    archivos: Vec<(PathBuf, Vec<u8>)>,
}

fn ignorado(ruta: &Path) -> bool {
    ruta.components().any(|parte| {
        parte
            .as_os_str()
            .to_str()
            .is_some_and(|nombre| IGNORADOS.contains(&nombre))
    })
}

fn ruta_segura(ruta: &Path) -> Result<PathBuf, String> {
    let texto = ruta.to_string_lossy().replace('\\', "/");
    let mut limpia = PathBuf::new();
    for parte in Path::new(&texto).components() {
        match parte {
            Component::Normal(nombre) => {
                let nombre = nombre
                    .to_str()
                    .ok_or("Hay un archivo con un nombre inválido.")?;
                if nombre.starts_with('.') || nombre.contains([':', '\0']) {
                    return Err(format!("La ruta \"{texto}\" no está permitida."));
                }
                limpia.push(nombre);
            }
            Component::CurDir => {}
            Component::ParentDir => {
                return Err(format!("La ruta \"{texto}\" intenta salir del paquete."))
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(format!("La ruta \"{texto}\" es absoluta."))
            }
        }
    }
    if limpia.as_os_str().is_empty() {
        return Err("Hay un archivo sin nombre.".into());
    }
    Ok(limpia)
}

fn validar_extension(ruta: &Path) -> Result<(), String> {
    let extension = ruta
        .extension()
        .and_then(|extension| extension.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if EXTENSIONES_LAYOUT.contains(&extension.as_str()) {
        Ok(())
    } else {
        Err(format!(
            "Un layout no puede traer el archivo \"{}\".",
            ruta.display()
        ))
    }
}

struct Lector {
    archivos: Vec<(PathBuf, Vec<u8>)>,
    total: u64,
}

impl Lector {
    fn sumar(&mut self, ruta: &Path, tamano: u64, datos: impl Read) -> Result<(), String> {
        if ignorado(ruta) {
            return Ok(());
        }
        let ruta = ruta_segura(ruta)?;
        validar_extension(&ruta)?;
        if self.archivos.len() >= TOPE_ARCHIVOS {
            return Err(format!("El paquete tiene más de {TOPE_ARCHIVOS} archivos."));
        }
        if tamano > TOPE_ARCHIVO {
            return Err(format!("El archivo \"{}\" pasa los 10 MB.", ruta.display()));
        }
        let mut bytes = Vec::new();
        datos
            .take(TOPE_ARCHIVO + 1)
            .read_to_end(&mut bytes)
            .map_err(|error| format!("No se pudo leer \"{}\": {error}", ruta.display()))?;
        if bytes.len() as u64 > TOPE_ARCHIVO {
            return Err(format!("El archivo \"{}\" pasa los 10 MB.", ruta.display()));
        }
        self.total += bytes.len() as u64;
        if self.total > TOPE_TOTAL {
            return Err("El paquete pasa los 20 MB.".into());
        }
        self.archivos.push((ruta, bytes));
        Ok(())
    }
}

fn leer_zip(origen: &Path) -> Result<Vec<(PathBuf, Vec<u8>)>, String> {
    let archivo = fs::File::open(origen).map_err(|error| error.to_string())?;
    let mut zip = zip::ZipArchive::new(archivo)
        .map_err(|_| "El archivo no es un .zip válido.".to_string())?;
    let mut lector = Lector {
        archivos: Vec::new(),
        total: 0,
    };
    for indice in 0..zip.len() {
        let entrada = zip
            .by_index(indice)
            .map_err(|error| format!("No se pudo leer el .zip: {error}"))?;
        if entrada.is_dir() {
            continue;
        }
        let nombre = PathBuf::from(entrada.name().unwrap_or_default().into_owned());
        if entrada.is_symlink() {
            return Err(format!(
                "El paquete trae un enlace (\"{}\"), y no se permiten.",
                nombre.display()
            ));
        }
        if entrada.enclosed_name().is_none() {
            ruta_segura(&nombre)?;
            return Err(format!(
                "La ruta \"{}\" no está permitida.",
                nombre.display()
            ));
        }
        let tamano = entrada.size();
        lector.sumar(&nombre, tamano, entrada)?;
    }
    Ok(lector.archivos)
}

fn leer_carpeta(origen: &Path) -> Result<Vec<(PathBuf, Vec<u8>)>, String> {
    let mut lector = Lector {
        archivos: Vec::new(),
        total: 0,
    };
    let mut pendientes = vec![origen.to_path_buf()];
    while let Some(carpeta) = pendientes.pop() {
        for entrada in fs::read_dir(&carpeta).map_err(|error| error.to_string())? {
            let entrada = entrada.map_err(|error| error.to_string())?;
            let ruta = entrada.path();
            let relativa = ruta
                .strip_prefix(origen)
                .map_err(|error| error.to_string())?;
            let tipo = entrada.file_type().map_err(|error| error.to_string())?;
            if tipo.is_symlink() {
                return Err(format!(
                    "El paquete trae un enlace (\"{}\"), y no se permiten.",
                    relativa.display()
                ));
            }
            if tipo.is_dir() {
                if !ignorado(relativa) {
                    pendientes.push(ruta);
                }
                continue;
            }
            let tamano = entrada.metadata().map_err(|error| error.to_string())?.len();
            let archivo = fs::File::open(&ruta).map_err(|error| error.to_string())?;
            lector.sumar(relativa, tamano, archivo)?;
        }
    }
    Ok(lector.archivos)
}

fn quitar_carpeta_envoltorio(archivos: &mut [(PathBuf, Vec<u8>)], manifiesto: &str) {
    if archivos
        .iter()
        .any(|(ruta, _)| ruta == Path::new(manifiesto))
    {
        return;
    }
    let Some(primera) = archivos
        .first()
        .and_then(|(ruta, _)| ruta.components().next())
        .map(|parte| parte.as_os_str().to_owned())
    else {
        return;
    };
    let todas_adentro = archivos.iter().all(|(ruta, _)| {
        ruta.components().count() > 1
            && ruta.components().next().map(|parte| parte.as_os_str()) == Some(&primera)
    });
    if !todas_adentro {
        return;
    }
    for (ruta, _) in archivos.iter_mut() {
        *ruta = ruta.components().skip(1).collect();
    }
}

fn convertir_en_id(texto: &str) -> String {
    let mut id = String::new();
    for c in texto.to_lowercase().chars() {
        let c = match c {
            'á' | 'à' | 'ä' | 'â' => 'a',
            'é' | 'è' | 'ë' | 'ê' => 'e',
            'í' | 'ì' | 'ï' | 'î' => 'i',
            'ó' | 'ò' | 'ö' | 'ô' => 'o',
            'ú' | 'ù' | 'ü' | 'û' => 'u',
            'ñ' => 'n',
            c => c,
        };
        if c.is_ascii_alphanumeric() || c == '_' {
            id.push(c);
        } else if !id.is_empty() && !id.ends_with('-') {
            id.push('-');
        }
    }
    id.trim_end_matches('-').chars().take(64).collect()
}

fn texto_de<'a>(valor: &'a Value, ruta: &[&str]) -> Option<&'a str> {
    ruta.iter()
        .try_fold(valor, |actual, clave| actual.get(clave))?
        .as_str()
}

fn validar_manifiesto(archivos: &[(PathBuf, Vec<u8>)]) -> Result<Value, String> {
    let (_, bytes) = archivos
        .iter()
        .find(|(ruta, _)| ruta == Path::new("layout.json"))
        .ok_or("Falta el archivo layout.json en la raíz del paquete.")?;
    if bytes.len() as u64 > TOPE_MANIFIESTO {
        return Err("El layout.json pasa los 256 KB.".into());
    }
    let manifiesto: Value = serde_json::from_slice(bytes)
        .map_err(|error| format!("El layout.json no es un JSON válido: {error}"))?;
    if !manifiesto.is_object() {
        return Err("El layout.json tiene que ser un objeto.".into());
    }
    let nombre = manifiesto
        .get("nombre")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or_default();
    if nombre.is_empty() || nombre.chars().count() > 80 {
        return Err("El layout.json necesita un \"nombre\" de hasta 80 letras.".into());
    }
    for clave in ["autor", "version", "descripcion"] {
        if manifiesto
            .get(clave)
            .is_some_and(|valor| !valor.is_string())
        {
            return Err(format!(
                "En el layout.json, \"{clave}\" tiene que ser texto."
            ));
        }
    }
    let existe = |ruta: &str| {
        ruta_segura(Path::new(ruta))
            .is_ok_and(|ruta| archivos.iter().any(|(propia, _)| *propia == ruta))
    };
    for ruta in [
        &["css"][..],
        &["fondo", "imagen"],
        &["escena", "imagen"],
        &["fuentes", "interfaz", "archivo"],
        &["fuentes", "terminal", "archivo"],
    ] {
        if let Some(archivo) = texto_de(&manifiesto, ruta) {
            if !existe(archivo) {
                return Err(format!(
                    "El layout.json nombra \"{archivo}\", pero ese archivo no está en el paquete."
                ));
            }
        }
    }
    Ok(manifiesto)
}

fn leer_paquete(origen: &Path) -> Result<Paquete, String> {
    let mut archivos = if origen.is_dir() {
        leer_carpeta(origen)?
    } else {
        leer_zip(origen)?
    };
    quitar_carpeta_envoltorio(&mut archivos, "layout.json");
    let manifiesto = validar_manifiesto(&archivos)?;
    let id = [
        manifiesto
            .get("id")
            .and_then(Value::as_str)
            .map(str::to_string),
        origen
            .file_stem()
            .and_then(|nombre| nombre.to_str())
            .map(convertir_en_id),
        manifiesto
            .get("nombre")
            .and_then(Value::as_str)
            .map(convertir_en_id),
    ]
    .into_iter()
    .flatten()
    .find(|id| id_valido(id))
    .ok_or("No se pudo sacar un id válido para el layout.")?;
    Ok(Paquete {
        id,
        manifiesto,
        archivos,
    })
}

fn instalar_en(destino_tipo: &Path, paquete: &Paquete) -> Result<(), String> {
    let marca = std::process::id();
    let temporal = destino_tipo.join(format!(".instalando-{}-{marca}", paquete.id));
    let viejo = destino_tipo.join(format!(".viejo-{}-{marca}", paquete.id));
    let destino = destino_tipo.join(&paquete.id);
    let _ = fs::remove_dir_all(&temporal);
    let escribir = || -> Result<(), String> {
        for (ruta, bytes) in &paquete.archivos {
            let final_ = temporal.join(ruta);
            if let Some(padre) = final_.parent() {
                fs::create_dir_all(padre).map_err(|error| error.to_string())?;
            }
            fs::write(&final_, bytes).map_err(|error| error.to_string())?;
        }
        Ok(())
    };
    if let Err(error) = escribir() {
        let _ = fs::remove_dir_all(&temporal);
        return Err(format!("No se pudo instalar: {error}"));
    }
    let habia = destino.exists();
    if habia {
        let _ = fs::remove_dir_all(&viejo);
        if let Err(error) = fs::rename(&destino, &viejo) {
            let _ = fs::remove_dir_all(&temporal);
            return Err(format!("No se pudo reemplazar el layout anterior: {error}"));
        }
    }
    if let Err(error) = fs::rename(&temporal, &destino) {
        if habia {
            let _ = fs::rename(&viejo, &destino);
        }
        let _ = fs::remove_dir_all(&temporal);
        return Err(format!("No se pudo instalar: {error}"));
    }
    if habia {
        let _ = fs::remove_dir_all(&viejo);
    }
    Ok(())
}

fn revision(destino_tipo: &Path, paquete: &Paquete) -> Value {
    let archivos: Vec<Value> = paquete
        .archivos
        .iter()
        .map(|(ruta, bytes)| {
            json!({
                "ruta": ruta.to_string_lossy().replace('\\', "/"),
                "tamano": bytes.len(),
            })
        })
        .collect();
    let tamano: usize = paquete.archivos.iter().map(|(_, bytes)| bytes.len()).sum();
    json!({
        "id": paquete.id,
        "nombre": paquete.manifiesto["nombre"],
        "autor": paquete.manifiesto.get("autor"),
        "version": paquete.manifiesto.get("version"),
        "descripcion": paquete.manifiesto.get("descripcion"),
        "archivos": archivos,
        "tamano": tamano,
        "reemplaza": destino_tipo.join(&paquete.id).exists(),
    })
}

fn quitar_en(destino_tipo: &Path, id: &str) -> Result<(), String> {
    if !id_valido(id) {
        return Err("Id de layout inválido.".into());
    }
    let carpeta = destino_tipo.join(id);
    if !carpeta.is_dir() {
        return Err("Ese layout no está instalado.".into());
    }
    fs::remove_dir_all(carpeta).map_err(|error| format!("No se pudo quitar: {error}"))
}

#[tauri::command]
pub async fn elegir_paquete(ventana: WebviewWindow) -> Result<Option<String>, String> {
    let eleccion = ventana
        .dialog()
        .file()
        .set_parent(&ventana)
        .add_filter("Layout (.zip)", &["zip"])
        .blocking_pick_file();
    let Some(eleccion) = eleccion else {
        return Ok(None);
    };
    let ruta = eleccion.into_path().map_err(|error| error.to_string())?;
    Ok(Some(ruta.display().to_string()))
}

#[tauri::command]
pub async fn revisar_layout(app: AppHandle, ruta: String) -> Result<Value, String> {
    let paquete = leer_paquete(Path::new(&ruta))?;
    Ok(revision(&carpeta_tipo(&app, "layouts")?, &paquete))
}

#[tauri::command]
pub async fn instalar_layout(app: AppHandle, ruta: String) -> Result<String, String> {
    let paquete = leer_paquete(Path::new(&ruta))?;
    instalar_en(&carpeta_tipo(&app, "layouts")?, &paquete)?;
    Ok(paquete.id)
}

#[tauri::command]
pub fn quitar_layout(app: AppHandle, id: String) -> Result<(), String> {
    quitar_en(&carpeta_tipo(&app, "layouts")?, &id)
}

#[cfg(test)]
mod pruebas {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn carpeta_prueba(nombre: &str) -> PathBuf {
        let carpeta =
            std::env::temp_dir().join(format!("mahzz-instalador-{nombre}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&carpeta);
        fs::create_dir_all(&carpeta).unwrap();
        carpeta
    }

    fn armar_zip(destino: &Path, archivos: &[(&str, &[u8])]) {
        let mut zip = zip::ZipWriter::new(fs::File::create(destino).unwrap());
        for (ruta, bytes) in archivos {
            zip.start_file(*ruta, SimpleFileOptions::default()).unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
    }

    type ArchivoPrueba<'a> = (&'a str, &'a [u8]);

    const MANIFIESTO: &[u8] = br#"{"nombre":"Mi Layout","autor":"Yo","css":"estilo.css"}"#;

    #[test]
    fn acepta_un_paquete_valido() {
        let base = carpeta_prueba("valido");
        let zip = base.join("mi-layout.zip");
        armar_zip(
            &zip,
            &[
                ("layout.json", MANIFIESTO),
                ("estilo.css", b"a{}"),
                ("img/fondo.png", b"png"),
            ],
        );
        let paquete = leer_paquete(&zip).unwrap();
        assert_eq!(paquete.id, "mi-layout");
        assert_eq!(paquete.archivos.len(), 3);
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn quita_la_carpeta_envoltorio_y_los_archivos_del_sistema() {
        let base = carpeta_prueba("envoltorio");
        let zip = base.join("Campamento Nocturno.zip");
        armar_zip(
            &zip,
            &[
                ("campamento/layout.json", MANIFIESTO),
                ("campamento/estilo.css", b"a{}"),
                ("__MACOSX/campamento/._estilo.css", b"x"),
                ("campamento/.DS_Store", b"x"),
            ],
        );
        let paquete = leer_paquete(&zip).unwrap();
        assert_eq!(paquete.id, "campamento-nocturno");
        let rutas: Vec<_> = paquete
            .archivos
            .iter()
            .map(|(ruta, _)| ruta.clone())
            .collect();
        assert_eq!(
            rutas,
            vec![PathBuf::from("layout.json"), PathBuf::from("estilo.css")]
        );
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn rechaza_paquetes_peligrosos_o_rotos() {
        let base = carpeta_prueba("rechazos");
        let casos: Vec<(&str, Vec<ArchivoPrueba>, &str)> = vec![
            (
                "js",
                vec![
                    ("layout.json", MANIFIESTO),
                    ("estilo.css", b""),
                    ("x.js", b"alert(1)"),
                ],
                "no puede traer",
            ),
            (
                "padre",
                vec![
                    ("layout.json", MANIFIESTO),
                    ("estilo.css", b""),
                    ("../fuera.css", b""),
                ],
                "salir del paquete",
            ),
            (
                "absoluta",
                vec![
                    ("layout.json", MANIFIESTO),
                    ("estilo.css", b""),
                    ("/etc/x.css", b""),
                ],
                "absoluta",
            ),
            ("roto", vec![("layout.json", b"{nombre")], "JSON válido"),
            (
                "sin-nombre",
                vec![("layout.json", br#"{"autor":"x"}"#)],
                "\"nombre\"",
            ),
            (
                "falta-css",
                vec![("layout.json", MANIFIESTO)],
                "no está en el paquete",
            ),
            (
                "sin-manifiesto",
                vec![("estilo.css", b"")],
                "Falta el archivo",
            ),
        ];
        for (nombre, archivos, mensaje) in casos {
            let zip = base.join(format!("{nombre}.zip"));
            armar_zip(&zip, &archivos);
            let error = leer_paquete(&zip).unwrap_err();
            assert!(error.contains(mensaje), "{nombre}: {error}");
        }
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn rechaza_paquetes_sobre_el_tope() {
        let base = carpeta_prueba("tope");
        let zip = base.join("grande.zip");
        let grande = vec![0u8; (TOPE_ARCHIVO + 1) as usize];
        armar_zip(
            &zip,
            &[
                ("layout.json", MANIFIESTO),
                ("estilo.css", b""),
                ("img/grande.png", &grande),
            ],
        );
        assert!(leer_paquete(&zip).unwrap_err().contains("10 MB"));
        let mediano = vec![0u8; (8 * 1024 * 1024) as usize];
        armar_zip(
            &zip,
            &[
                ("layout.json", MANIFIESTO),
                ("estilo.css", b""),
                ("a.png", &mediano),
                ("b.png", &mediano),
                ("c.png", &mediano),
            ],
        );
        assert!(leer_paquete(&zip).unwrap_err().contains("20 MB"));
        fs::write(base.join("no-zip.zip"), b"hola").unwrap();
        assert!(leer_paquete(&base.join("no-zip.zip"))
            .unwrap_err()
            .contains(".zip válido"));
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn instala_desde_carpeta_y_reemplaza_sin_restos() {
        let base = carpeta_prueba("instalar");
        let origen = base.join("origen");
        fs::create_dir_all(origen.join("img")).unwrap();
        fs::write(origen.join("layout.json"), MANIFIESTO).unwrap();
        fs::write(origen.join("estilo.css"), "a{}").unwrap();
        fs::write(origen.join("img").join("viejo.png"), "x").unwrap();
        let destino = base.join("layouts");
        fs::create_dir_all(&destino).unwrap();
        let paquete = leer_paquete(&origen).unwrap();
        assert_eq!(paquete.id, "origen");
        assert_eq!(revision(&destino, &paquete)["reemplaza"], false);
        instalar_en(&destino, &paquete).unwrap();
        assert!(destino.join("origen/img/viejo.png").is_file());

        fs::remove_file(origen.join("img").join("viejo.png")).unwrap();
        fs::write(origen.join("estilo.css"), "b{}").unwrap();
        let paquete = leer_paquete(&origen).unwrap();
        assert_eq!(revision(&destino, &paquete)["reemplaza"], true);
        instalar_en(&destino, &paquete).unwrap();
        assert_eq!(
            fs::read_to_string(destino.join("origen/estilo.css")).unwrap(),
            "b{}"
        );
        assert!(!destino.join("origen/img/viejo.png").exists());
        let restos: Vec<_> = fs::read_dir(&destino).unwrap().flatten().collect();
        assert_eq!(restos.len(), 1);

        quitar_en(&destino, "origen").unwrap();
        assert!(!destino.join("origen").exists());
        assert!(quitar_en(&destino, "origen").is_err());
        assert!(quitar_en(&destino, "../origen").is_err());
        fs::remove_dir_all(&base).unwrap();
    }

    #[test]
    fn un_fallo_a_mitad_no_deja_archivos() {
        let base = carpeta_prueba("fallo");
        let destino = base.join("layouts");
        fs::create_dir_all(&destino).unwrap();
        let paquete = Paquete {
            id: "roto".into(),
            manifiesto: json!({"nombre": "Roto"}),
            archivos: vec![
                (PathBuf::from("layout.json"), b"{}".to_vec()),
                (PathBuf::from("img"), b"archivo".to_vec()),
                (PathBuf::from("img/fondo.png"), b"x".to_vec()),
            ],
        };
        assert!(instalar_en(&destino, &paquete).is_err());
        assert_eq!(fs::read_dir(&destino).unwrap().count(), 0);
        fs::remove_dir_all(&base).unwrap();
    }
}
