use std::{
    env,
    path::{Path, PathBuf},
    process::Command,
};

#[cfg(target_os = "macos")]
#[path = "en_mac.rs"]
mod propio;
#[cfg(windows)]
#[path = "en_windows.rs"]
mod propio;

#[cfg(windows)]
pub mod accesos;
#[cfg(target_os = "macos")]
pub mod menu;
#[cfg(windows)]
pub mod registro;

#[cfg(target_os = "macos")]
pub use propio::preparar_entorno;
pub use propio::{
    abrir, ceder_frente, cifrar, enviar_a_papelera, es_ejecutable, linea_de_comandos,
    listar_procesos, mostrar_en_carpeta, ruta_nativa, separar_proceso,
};

pub struct Proceso {
    pub pid: u32,
    pub padre: u32,
    pub nombre: String,
}

pub trait SinVentana {
    fn sin_ventana(&mut self) -> &mut Self;
}

impl SinVentana for Command {
    fn sin_ventana(&mut self) -> &mut Self {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            self.creation_flags(0x0800_0000);
        }
        self
    }
}

pub fn carpeta_usuario() -> Option<PathBuf> {
    env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}

pub fn dentro_de(ruta: &Path, carpeta: &Path) -> bool {
    let separador = std::path::MAIN_SEPARATOR;
    let ruta = ruta.to_string_lossy().to_lowercase();
    let carpeta = carpeta.to_string_lossy().to_lowercase();
    ruta == carpeta
        || ruta.starts_with(&format!(
            "{}{separador}",
            carpeta.trim_end_matches(separador)
        ))
}
