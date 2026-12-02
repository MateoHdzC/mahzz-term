use std::{
    mem::size_of,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    slice,
};

use windows::{
    core::{w, HSTRING, PCWSTR},
    Wdk::System::Threading::{NtQueryInformationProcess, ProcessCommandLineInformation},
    Win32::{
        Foundation::{
            CloseHandle, LocalFree, SetHandleInformation, HANDLE_FLAGS, HANDLE_FLAG_INHERIT,
            HLOCAL, UNICODE_STRING,
        },
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
        System::{
            Console::{GetStdHandle, STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE},
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
            Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
        },
        UI::{
            Shell::{
                SHFileOperationW, ShellExecuteW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI,
                FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW,
            },
            WindowsAndMessaging::{AllowSetForegroundWindow, SW_SHOWNORMAL},
        },
    },
};

use super::Proceso;

const PROCESO_SEPARADO: u32 = 0x0000_0008;
const NUEVO_GRUPO: u32 = 0x0000_0200;

pub fn ruta_nativa(texto: &str) -> PathBuf {
    PathBuf::from(texto.replace('/', "\\"))
}

pub fn es_ejecutable(_ruta: &Path) -> bool {
    false
}

pub fn separar_proceso(comando: &mut Command) {
    for cual in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE] {
        unsafe {
            if let Ok(manija) = GetStdHandle(cual) {
                if !manija.is_invalid() {
                    let _ = SetHandleInformation(manija, HANDLE_FLAG_INHERIT.0, HANDLE_FLAGS(0));
                }
            }
        }
    }
    comando.creation_flags(PROCESO_SEPARADO | NUEVO_GRUPO);
}

pub fn ceder_frente(pid: u32) {
    unsafe {
        let _ = AllowSetForegroundWindow(pid);
    }
}

pub fn abrir(destino: &str) -> Result<(), String> {
    let resultado = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(destino),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    if resultado.0 as isize > 32 {
        Ok(())
    } else {
        Err("Windows no pudo abrirlo".to_string())
    }
}

pub fn mostrar_en_carpeta(ruta: &Path) -> Result<(), String> {
    let carpeta = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
    let destino = ruta.to_string_lossy().replace('/', "\\");
    Command::new(Path::new(&carpeta).join("explorer.exe"))
        .raw_arg(format!("/select,\"{destino}\""))
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("No se pudo abrir el Explorador: {error}"))
}

pub fn cifrar(datos: &[u8], proteger: bool) -> Result<Vec<u8>, String> {
    let entrada = CRYPT_INTEGER_BLOB {
        cbData: datos.len() as u32,
        pbData: datos.as_ptr() as *mut u8,
    };
    let mut salida = CRYPT_INTEGER_BLOB::default();
    unsafe {
        if proteger {
            CryptProtectData(
                &entrada,
                PCWSTR::null(),
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut salida,
            )
        } else {
            CryptUnprotectData(
                &entrada,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut salida,
            )
        }
        .map_err(|error| error.to_string())?;
        let resultado = slice::from_raw_parts(salida.pbData, salida.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(salida.pbData as *mut _)));
        Ok(resultado)
    }
}

pub fn listar_procesos() -> Vec<Proceso> {
    let mut procesos = Vec::new();
    unsafe {
        let Ok(foto) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return procesos;
        };
        let mut entrada = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        if Process32FirstW(foto, &mut entrada).is_ok() {
            loop {
                let largo = entrada
                    .szExeFile
                    .iter()
                    .position(|caracter| *caracter == 0)
                    .unwrap_or(entrada.szExeFile.len());
                procesos.push(Proceso {
                    pid: entrada.th32ProcessID,
                    padre: entrada.th32ParentProcessID,
                    nombre: String::from_utf16_lossy(&entrada.szExeFile[..largo]),
                });
                if Process32NextW(foto, &mut entrada).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(foto);
    }
    procesos
}

pub fn linea_de_comandos(pid: u32) -> Option<String> {
    unsafe {
        let proceso = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut largo = 0u32;
        let _ = NtQueryInformationProcess(
            proceso,
            ProcessCommandLineInformation,
            std::ptr::null_mut(),
            0,
            &mut largo,
        );
        let mut linea = None;
        if largo as usize >= size_of::<UNICODE_STRING>() {
            let mut buffer = vec![0u64; (largo as usize).div_ceil(8)];
            let estado = NtQueryInformationProcess(
                proceso,
                ProcessCommandLineInformation,
                buffer.as_mut_ptr().cast(),
                largo,
                &mut largo,
            );
            let texto = &*buffer.as_ptr().cast::<UNICODE_STRING>();
            if estado.is_ok() && !texto.Buffer.is_null() && texto.Length > 0 {
                let caracteres =
                    std::slice::from_raw_parts(texto.Buffer.0, texto.Length as usize / 2);
                linea = Some(String::from_utf16_lossy(caracteres));
            }
        }
        let _ = CloseHandle(proceso);
        linea
    }
}

pub fn enviar_a_papelera(rutas: &[String]) -> Result<(), String> {
    let mut lista: Vec<u16> = Vec::new();
    for ruta in rutas {
        lista.extend(ruta.encode_utf16());
        lista.push(0);
    }
    lista.push(0);
    let mut operacion = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: PCWSTR(lista.as_ptr()),
        fFlags: (FOF_ALLOWUNDO.0 | FOF_NOCONFIRMATION.0 | FOF_SILENT.0 | FOF_NOERRORUI.0) as u16,
        ..Default::default()
    };
    let codigo = unsafe { SHFileOperationW(&mut operacion) };
    if codigo != 0 || operacion.fAnyOperationsAborted.as_bool() {
        Err(format!(
            "Windows no pudo mandarlo a la papelera (código {codigo})"
        ))
    } else {
        Ok(())
    }
}
