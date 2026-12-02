use std::{
    env, fs,
    os::unix::{fs::PermissionsExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    sync::Mutex,
};

use objc2_foundation::{NSFileManager, NSString, NSURL};
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, CHACHA20_POLY1305, NONCE_LEN};
use security_framework::passwords::{get_generic_password, set_generic_password};

use super::Proceso;

const LLAVERO_SERVICIO: &str = "com.mahzz.mahzzterm";
const LLAVERO_CUENTA: &str = "clave-local";
const NO_ENCONTRADO: i32 = -25300;
const EXTENSIONES_PELIGROSAS: &[&str] = &[
    "action", "app", "command", "dmg", "mpkg", "pkg", "prefpane", "scpt", "scptd", "terminal",
    "tool", "workflow",
];

static CLAVE: Mutex<Option<[u8; 32]>> = Mutex::new(None);

pub fn ruta_nativa(texto: &str) -> PathBuf {
    PathBuf::from(texto)
}

pub fn es_ejecutable(ruta: &Path) -> bool {
    let peligrosa = ruta
        .extension()
        .and_then(|valor| valor.to_str())
        .is_some_and(|valor| EXTENSIONES_PELIGROSAS.contains(&valor.to_ascii_lowercase().as_str()));
    peligrosa
        || fs::metadata(ruta)
            .is_ok_and(|datos| datos.is_file() && datos.permissions().mode() & 0o111 != 0)
}

pub fn separar_proceso(comando: &mut Command) {
    comando.process_group(0);
}

pub fn ceder_frente(_pid: u32) {}

pub fn preparar_entorno() {
    let salida = Command::new("/bin/zsh")
        .args(["-lc", "printf '\\n%s' \"$PATH\""])
        .output();
    let Ok(salida) = salida else { return };
    let texto = String::from_utf8_lossy(&salida.stdout);
    if let Some(ruta) = texto.lines().last().filter(|ruta| ruta.contains("/bin")) {
        env::set_var("PATH", ruta);
    }
}

pub fn abrir(destino: &str) -> Result<(), String> {
    if destino.starts_with('-') {
        return Err("Ruta inválida".to_string());
    }
    let abierto = Command::new("/usr/bin/open")
        .arg(destino)
        .status()
        .is_ok_and(|estado| estado.success());
    if abierto {
        Ok(())
    } else {
        Err("macOS no pudo abrirlo".to_string())
    }
}

pub fn mostrar_en_carpeta(ruta: &Path) -> Result<(), String> {
    let abierto = Command::new("/usr/bin/open")
        .arg("-R")
        .arg(ruta)
        .status()
        .is_ok_and(|estado| estado.success());
    if abierto {
        Ok(())
    } else {
        Err("No se pudo abrir Finder".to_string())
    }
}

fn clave_del_llavero() -> Result<[u8; 32], String> {
    let mut guardada = CLAVE.lock().map_err(|error| error.to_string())?;
    if let Some(clave) = *guardada {
        return Ok(clave);
    }
    let clave = match get_generic_password(LLAVERO_SERVICIO, LLAVERO_CUENTA) {
        Ok(bytes) => bytes
            .try_into()
            .map_err(|_| "La clave del llavero no es válida".to_string())?,
        Err(error) if error.code() == NO_ENCONTRADO => {
            let mut nueva = [0u8; 32];
            getrandom::fill(&mut nueva).map_err(|error| error.to_string())?;
            set_generic_password(LLAVERO_SERVICIO, LLAVERO_CUENTA, &nueva)
                .map_err(|error| error.to_string())?;
            nueva
        }
        Err(error) => return Err(error.to_string()),
    };
    *guardada = Some(clave);
    Ok(clave)
}

fn cifrar_con(clave: &[u8; 32], datos: &[u8], proteger: bool) -> Result<Vec<u8>, String> {
    let fallo = |_| "No se pudieron leer los datos cifrados".to_string();
    let clave = LessSafeKey::new(UnboundKey::new(&CHACHA20_POLY1305, clave).map_err(fallo)?);
    if proteger {
        let mut nonce = [0u8; NONCE_LEN];
        getrandom::fill(&mut nonce).map_err(|error| error.to_string())?;
        let mut cuerpo = datos.to_vec();
        clave
            .seal_in_place_append_tag(
                Nonce::assume_unique_for_key(nonce),
                Aad::empty(),
                &mut cuerpo,
            )
            .map_err(fallo)?;
        return Ok([nonce.as_slice(), &cuerpo].concat());
    }
    let (nonce, cuerpo) = datos
        .split_at_checked(NONCE_LEN)
        .ok_or("Los datos cifrados están incompletos")?;
    let mut cuerpo = cuerpo.to_vec();
    let nonce = Nonce::try_assume_unique_for_key(nonce).map_err(fallo)?;
    let abierto = clave
        .open_in_place(nonce, Aad::empty(), &mut cuerpo)
        .map_err(fallo)?;
    Ok(abierto.to_vec())
}

pub fn cifrar(datos: &[u8], proteger: bool) -> Result<Vec<u8>, String> {
    cifrar_con(&clave_del_llavero()?, datos, proteger)
}

fn leer_proceso(linea: &str) -> Option<Proceso> {
    let (pid, resto) = linea.trim_start().split_once(char::is_whitespace)?;
    let (padre, programa) = resto.trim_start().split_once(char::is_whitespace)?;
    let programa = programa.trim();
    Some(Proceso {
        pid: pid.parse().ok()?,
        padre: padre.parse().ok()?,
        nombre: programa.rsplit('/').next().unwrap_or(programa).to_string(),
    })
}

pub fn listar_procesos() -> Vec<Proceso> {
    let Ok(salida) = Command::new("/bin/ps")
        .args(["-axo", "pid=,ppid=,comm="])
        .output()
    else {
        return Vec::new();
    };
    String::from_utf8_lossy(&salida.stdout)
        .lines()
        .filter_map(leer_proceso)
        .collect()
}

pub fn linea_de_comandos(pid: u32) -> Option<String> {
    let salida = Command::new("/bin/ps")
        .args(["-ww", "-o", "command=", "-p", &pid.to_string()])
        .output()
        .ok()?;
    let mut linea = String::from_utf8_lossy(&salida.stdout).trim().to_string();
    if linea.is_empty() {
        return None;
    }
    let script = linea
        .split_whitespace()
        .skip(1)
        .filter(|parte| parte.starts_with('/'))
        .find_map(|parte| fs::canonicalize(parte).ok());
    if let Some(script) = script {
        linea.push(' ');
        linea.push_str(&script.to_string_lossy());
    }
    Some(linea)
}

pub fn enviar_a_papelera(rutas: &[String]) -> Result<(), String> {
    let archivos = NSFileManager::defaultManager();
    for ruta in rutas {
        let url = NSURL::fileURLWithPath(&NSString::from_str(ruta));
        archivos
            .trashItemAtURL_resultingItemURL_error(&url, None)
            .map_err(|error| error.localizedDescription().to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod pruebas {
    use super::*;

    #[test]
    fn cifra_y_descifra() {
        let clave = [7u8; 32];
        let cifrado = cifrar_con(&clave, b"secreto", true).unwrap();
        assert_ne!(cifrado, b"secreto");
        assert_eq!(cifrar_con(&clave, &cifrado, false).unwrap(), b"secreto");
        assert!(cifrar_con(&[8u8; 32], &cifrado, false).is_err());
        assert!(cifrar_con(&clave, b"corto", false).is_err());
    }

    #[test]
    fn lee_procesos_con_espacios() {
        let linea = "  501     1 /Applications/Mi App.app/Contents/MacOS/Mi App";
        let proceso = leer_proceso(linea).unwrap();
        assert_eq!((proceso.pid, proceso.padre), (501, 1));
        assert_eq!(proceso.nombre, "Mi App");
    }

    #[test]
    fn no_abre_programas() {
        assert!(es_ejecutable(Path::new("/bin/ls")));
        assert!(es_ejecutable(Path::new("/x/Algo.app")));
        assert!(!es_ejecutable(Path::new("/etc/hosts")));
    }
}
