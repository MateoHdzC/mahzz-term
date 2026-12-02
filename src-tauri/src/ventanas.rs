use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU32, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use serde_json::{json, Value};
use tauri::{
    async_runtime::spawn_blocking, AppHandle, LogicalPosition, Manager, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder, Window,
};
#[cfg(windows)]
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Settings3, ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
#[cfg(windows)]
use windows::core::Interface;

pub const ARGUMENTOS_NAVEGADOR: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --enable-features=NetworkServiceInProcess2 --in-process-gpu --js-flags=--max-semi-space-size=1";

#[derive(Default)]
pub struct Traspasos {
    pendientes: Mutex<HashMap<String, Value>>,
    ultima_ventana: AtomicU32,
}

#[cfg(not(windows))]
pub fn preparar_webview(_ventana: &WebviewWindow) -> tauri::Result<()> {
    Ok(())
}

#[cfg(windows)]
pub fn preparar_webview(ventana: &WebviewWindow) -> tauri::Result<()> {
    ventana.with_webview(|webview| unsafe {
        let Ok(nucleo) = webview.controller().CoreWebView2() else {
            return;
        };
        let Ok(ajustes) = nucleo.Settings() else {
            return;
        };
        if let Ok(ajustes) = ajustes.cast::<ICoreWebView2Settings3>() {
            let _ = ajustes.SetAreBrowserAcceleratorKeysEnabled(false);
        }
    })
}

#[cfg(not(windows))]
#[tauri::command]
pub fn definir_memoria_baja(_baja: bool) -> Result<(), String> {
    Ok(())
}

#[cfg(windows)]
#[tauri::command]
pub fn definir_memoria_baja(ventana: WebviewWindow, baja: bool) -> Result<(), String> {
    ventana
        .with_webview(move |webview| unsafe {
            let Ok(nucleo) = webview.controller().CoreWebView2() else {
                return;
            };
            if let Ok(nucleo) = nucleo.cast::<ICoreWebView2_19>() {
                let nivel = if baja {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = nucleo.SetMemoryUsageTargetLevel(nivel);
            }
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn abrir_ventana(
    app: AppHandle,
    traspaso: Option<Value>,
    x: Option<f64>,
    y: Option<f64>,
) -> Result<String, String> {
    crear_ventana(&app, traspaso, x, y)
}

pub fn ventana_en_carpeta(app: &AppHandle, carpeta: &str) -> Result<String, String> {
    let traspaso = json!({
        "tituloManual": null,
        "color": null,
        "nodo": {
            "tipo": "panel",
            "activo": true,
            "datos": { "sesion": null, "carpeta": carpeta, "contenido": null }
        }
    });
    crear_ventana(app, Some(traspaso), None, None)
}

fn crear_ventana(
    app: &AppHandle,
    traspaso: Option<Value>,
    x: Option<f64>,
    y: Option<f64>,
) -> Result<String, String> {
    let traspasos = app.state::<Traspasos>();
    let numero = traspasos.ultima_ventana.fetch_add(1, Ordering::Relaxed) + 1;
    let etiqueta = format!("ventana-{numero}");

    if let Some(datos) = traspaso {
        traspasos
            .pendientes
            .lock()
            .map_err(|error| error.to_string())?
            .insert(etiqueta.clone(), datos);
    }

    let constructor =
        WebviewWindowBuilder::new(app, &etiqueta, WebviewUrl::App("index.html".into()))
            .title("MahzzTerm")
            .inner_size(1100.0, 700.0)
            .min_inner_size(520.0, 320.0)
            .visible(false)
            .additional_browser_args(ARGUMENTOS_NAVEGADOR)
            .disable_drag_drop_handler();

    #[cfg(windows)]
    let constructor = constructor
        .decorations(false)
        .transparent(true)
        .shadow(false);
    #[cfg(target_os = "macos")]
    let constructor = constructor
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);

    let ventana = constructor.build().map_err(|error| error.to_string())?;
    match (x, y) {
        (Some(x), Some(y)) => ventana
            .set_position(LogicalPosition::new(x, y))
            .map_err(|error| error.to_string())?,
        _ => ventana.center().map_err(|error| error.to_string())?,
    }
    preparar_webview(&ventana).map_err(|error| error.to_string())?;
    Ok(etiqueta)
}

#[tauri::command]
pub async fn esperar_traspaso(
    app: AppHandle,
    etiqueta: String,
    segundos: u64,
) -> Result<bool, String> {
    spawn_blocking(move || {
        let traspasos = app.state::<Traspasos>();
        let limite = Instant::now() + Duration::from_secs(segundos);
        loop {
            let pendiente = traspasos
                .pendientes
                .lock()
                .map_err(|error| error.to_string())?
                .contains_key(&etiqueta);
            if !pendiente {
                return Ok(true);
            }
            if Instant::now() >= limite {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        let cancelado = traspasos
            .pendientes
            .lock()
            .map_err(|error| error.to_string())?
            .remove(&etiqueta)
            .is_some();
        if cancelado {
            if let Some(ventana) = app.get_webview_window(&etiqueta) {
                let _ = ventana.destroy();
            }
        }
        Ok(!cancelado)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn tomar_traspaso(
    ventana: Window,
    traspasos: State<'_, Traspasos>,
) -> Result<Option<Value>, String> {
    Ok(traspasos
        .pendientes
        .lock()
        .map_err(|error| error.to_string())?
        .remove(ventana.label()))
}
