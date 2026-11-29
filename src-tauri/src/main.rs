#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let argumentos: Vec<String> = std::env::args().collect();
    if let Some(posicion) = argumentos
        .iter()
        .position(|argumento| argumento == "--hook")
    {
        let agente = argumentos
            .get(posicion + 1)
            .map(String::as_str)
            .unwrap_or("");
        mahzzterm_lib::correr_gancho(agente);
    } else if std::env::args().any(|argumento| argumento == "--mcp") {
        mahzzterm_lib::correr_mcp();
    } else if std::env::args().any(|argumento| argumento == "--quitar-integracion") {
        mahzzterm_lib::quitar_integracion();
    } else {
        mahzzterm_lib::iniciar();
    }
}
