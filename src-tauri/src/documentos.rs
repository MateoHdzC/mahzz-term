use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

use sha2::{Digest, Sha256};
use tauri::async_runtime::spawn_blocking;

use crate::sistema::SinVentana;

const ESPERA_MAXIMA: Duration = Duration::from_secs(90);

const WORD: &[&str] = &["doc", "docx", "docm", "rtf", "odt"];
const PRESENTACION: &[&str] = &["ppt", "pptx", "pptm", "pps", "ppsx", "odp"];

#[cfg(windows)]
const SCRIPT_WORD: &str = r#"
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject Word.Application
try {
    $app.Visible = $false
    $app.DisplayAlerts = 0
    $app.AutomationSecurity = 3
    $doc = $app.Documents.Open($env:MAHZZ_ORIGEN, $false, $true, $false, 'mahzz-sin-clave')
    try { $doc.ExportAsFixedFormat($env:MAHZZ_DESTINO, 17) } finally { $doc.Close(0) }
} finally {
    if ($app.Documents.Count -eq 0) { $app.Quit() }
}
"#;

#[cfg(windows)]
const SCRIPT_PRESENTACION: &str = r#"
$ErrorActionPreference = 'Stop'
$app = New-Object -ComObject PowerPoint.Application
try {
    $app.AutomationSecurity = 3
    $pres = $app.Presentations.Open($env:MAHZZ_ORIGEN, -1, 0, 0)
    try { $pres.SaveAs($env:MAHZZ_DESTINO, 32) } finally { $pres.Close() }
} finally {
    if ($app.Presentations.Count -eq 0) { $app.Quit() }
}
"#;

fn extension(ruta: &Path) -> String {
    ruta.extension()
        .and_then(|valor| valor.to_str())
        .unwrap_or("")
        .to_lowercase()
}

fn carpeta_vistas() -> Result<PathBuf, String> {
    let carpeta = env::temp_dir().join("mahzzterm-vistas");
    fs::create_dir_all(&carpeta).map_err(|error| error.to_string())?;
    Ok(carpeta)
}

fn clave(ruta: &Path) -> Result<String, String> {
    let datos = fs::metadata(ruta).map_err(|error| error.to_string())?;
    let fecha = datos
        .modified()
        .ok()
        .and_then(|momento| momento.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |duracion| duracion.as_millis());
    let mut hash = Sha256::new();
    hash.update(ruta.to_string_lossy().to_lowercase().as_bytes());
    hash.update(fecha.to_le_bytes());
    hash.update(datos.len().to_le_bytes());
    Ok(hash
        .finalize()
        .iter()
        .take(12)
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn esperar(mut comando: Command) {
    let Ok(mut hijo) = comando
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .sin_ventana()
        .spawn()
    else {
        return;
    };
    let inicio = Instant::now();
    while matches!(hijo.try_wait(), Ok(None)) {
        if inicio.elapsed() > ESPERA_MAXIMA {
            let _ = hijo.kill();
            return;
        }
        thread::sleep(Duration::from_millis(150));
    }
}

#[cfg(not(windows))]
fn con_office(_origen: &Path, _destino: &Path, _tipo: &str) -> bool {
    false
}

#[cfg(windows)]
fn con_office(origen: &Path, destino: &Path, tipo: &str) -> bool {
    let script = if WORD.contains(&tipo) {
        SCRIPT_WORD
    } else {
        SCRIPT_PRESENTACION
    };
    let mut comando = Command::new("powershell.exe");
    comando
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ])
        .env("MAHZZ_ORIGEN", origen)
        .env("MAHZZ_DESTINO", destino);
    esperar(comando);
    destino.is_file()
}

#[cfg(not(windows))]
fn libreoffice() -> Option<PathBuf> {
    let ruta = PathBuf::from("/Applications/LibreOffice.app/Contents/MacOS/soffice");
    ruta.is_file().then_some(ruta)
}

#[cfg(windows)]
fn libreoffice() -> Option<PathBuf> {
    ["ProgramFiles", "ProgramFiles(x86)"]
        .iter()
        .filter_map(env::var_os)
        .map(|base| {
            PathBuf::from(base)
                .join("LibreOffice")
                .join("program")
                .join("soffice.exe")
        })
        .find(|ruta| ruta.is_file())
}

fn con_libreoffice(origen: &Path, destino: &Path) -> bool {
    let Some(soffice) = libreoffice() else {
        return false;
    };
    let Ok(salida) =
        carpeta_vistas().map(|carpeta| carpeta.join(format!("lo-{}", std::process::id())))
    else {
        return false;
    };
    if fs::create_dir_all(&salida).is_err() {
        return false;
    }
    let mut comando = Command::new(soffice);
    comando
        .arg("--headless")
        .arg("--norestore")
        .arg("--convert-to")
        .arg("pdf")
        .arg("--outdir")
        .arg(&salida)
        .arg(origen);
    let convertido = origen
        .file_stem()
        .map(|nombre| salida.join(nombre).with_extension("pdf"));
    esperar(comando);
    let listo = convertido
        .as_ref()
        .is_some_and(|pdf| fs::rename(pdf, destino).is_ok());
    let _ = fs::remove_dir_all(&salida);
    listo
}

#[tauri::command]
pub async fn documento_a_pdf(ruta: String) -> Result<Option<String>, String> {
    spawn_blocking(move || {
        let origen = PathBuf::from(&ruta);
        if !origen.is_file() {
            return Err("El archivo no existe".to_string());
        }
        let tipo = extension(&origen);
        if !WORD.contains(&tipo.as_str()) && !PRESENTACION.contains(&tipo.as_str()) {
            return Err("Este tipo de documento no se puede convertir".to_string());
        }
        let destino = carpeta_vistas()?.join(format!("{}.pdf", clave(&origen)?));
        if destino.is_file() {
            return Ok(Some(destino.display().to_string()));
        }
        let parcial = destino.with_extension("parcial.pdf");
        let _ = fs::remove_file(&parcial);
        if con_office(&origen, &parcial, &tipo) || con_libreoffice(&origen, &parcial) {
            fs::rename(&parcial, &destino).map_err(|error| error.to_string())?;
            return Ok(Some(destino.display().to_string()));
        }
        let _ = fs::remove_file(&parcial);
        Ok(None)
    })
    .await
    .map_err(|error| error.to_string())?
}
