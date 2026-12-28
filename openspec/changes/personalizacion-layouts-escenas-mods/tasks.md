# Tasks

## 1. Base de paquetes (Rust)

- [ ] 1.1 Sumar el crate `zip` con solo deflate y verificar que `cargo build` pasa y que el instalador crece menos de 1 MB.
- [ ] 1.2 Crear el módulo de paquetes con las carpetas `datos/layouts/`, `datos/mods/` y `datos/mods-datos/`, y verificar con un test que se crean bajo `carpeta_datos`.
- [ ] 1.3 Validar un paquete (`.zip` o carpeta) antes de extraer: rutas sin `..` ni absolutas, extensiones permitidas por tipo, 20 MB de tope y manifiesto con campos obligatorios. Verificar con tests de Rust: paquete válido, `.js` en un layout, ruta con `..`, ruta absoluta, sobre el tope y manifiesto roto, cada uno con su mensaje.
- [ ] 1.4 Extraer a una carpeta temporal y renombrarla a la final, con reemplazo cuando el id ya existe. Verificar con un test que un fallo a mitad no deja archivos.
- [ ] 1.5 Comandos de Tauri para listar, instalar (en dos pasos: revisar y confirmar), quitar y leer un archivo de texto de un paquete sin instalar. Verificar con tests de cada comando sobre una carpeta temporal.

## 2. Protocolo propio y CSP

- [ ] 2.1 Registrar el protocolo `mahzz-paquete` sirviendo solo archivos de paquetes instalados y `.js` solo de mods activos. Verificar con tests que `..`, rutas absolutas, enlaces y `.js` de un mod apagado devuelven 404.
- [ ] 2.2 Sumar el origen del protocolo a `img-src`, `font-src`, `style-src` y `script-src` de la CSP, en Windows y en macOS. Verificar que una imagen del protocolo carga y que un `url(https://...)` queda bloqueado en la consola.

## 3. Layouts

- [ ] 3.1 Definir el formato de `layout.json` (disposicion, colores, fuentes, fondo, css, escena) en `docs/layouts.md`, con un ejemplo, y validarlo en Rust. Verificar con tests de campos válidos e inválidos.
- [ ] 3.2 Aplicar un layout combinándolo con los ajustes: posición de pestañas y paneles, colores y ANSI, fuentes con `@font-face`, fondo y CSS con los `url()` reescritos. Verificar en la app con el ejemplo que lo que el layout no define queda como en los Ajustes.
- [ ] 3.3 Guardar `layoutActivo` en los ajustes, aplicarlo al abrir y en todas las ventanas al cambiarlo. Verificar abriendo dos ventanas, cambiando de layout y reabriendo la app.
- [ ] 3.4 Ajustes → Apariencia: lista de layouts con vista previa, autor y versión, más los botones Instalar, Usar y Quitar (con vuelta a "Por defecto" si era el activo). Verificar los tres flujos en la app.
- [ ] 3.5 Atajo `Ctrl+Shift+L` (`Cmd+Shift+L` en Mac) para recorrer layouts con aviso del nombre, y comandos en la paleta. Verificar con un layout cuyo CSS esconde la barra de pestañas que el atajo y la paleta siguen funcionando.
- [ ] 3.6 Textos en español e inglés en `src/i18n.ts` y sección de layouts en `docs/funciones.md` y el README. Verificar la interfaz en los dos idiomas.

## 4. Escenas

- [ ] 4.1 Emitir `mahzz:agente` desde `src/agentes.ts` cuando un agente aparece, cambia de estado o se cierra. Verificar en la app con Claude Code que el evento llega con programa, pestaña y estado.
- [ ] 4.2 Validar la sección `escena` en Rust: ubicación, tamaño, sprites por estado y por programa, cuadros y velocidad, lugares con acciones de la lista cerrada compartida en un JSON, y archivos existentes. Verificar con tests de una acción desconocida y de una imagen faltante.
- [ ] 4.3 Dibujar la zona de escena (abajo, a un costado o detrás) con fondo y lugares, y que las terminales usen el resto del espacio. Verificar con el layout de ejemplo en las tres ubicaciones.
- [ ] 4.4 Personajes por agente según estado y programa, ubicados en el lugar que acepta su programa o en la franja libre, animados con `steps()` y quietos con reducir movimiento. Verificar que el personaje de Claude cambia a "te necesita" en menos de un segundo cuando pide permiso.
- [ ] 4.5 Clic en un personaje lleva a su pestaña y su panel, con un tooltip de nombre, pestaña y estado; las acciones de los lugares funcionan con clic o doble clic. Verificar cada acción de la lista en la app.
- [ ] 4.6 Franja de anuncios con los últimos 20 eventos, botón y comando para esconder la escena recordado por layout, y pausa cuando la ventana no se ve. Verificar que la elección sigue al reabrir.
- [ ] 4.7 Armar un layout de ejemplo con escena (arte simple propio o de dominio público) en `ejemplos/`, documentar las escenas en `docs/layouts.md` y verificar que se instala y funciona desde cero.

## 5. Mods

- [ ] 5.1 Definir `mod.json` (id, nombre, versión, autor, descripción, entrada, `apiVersion`) y validarlo en Rust. Verificar con tests de manifiestos válidos, sin entrada y con una `apiVersion` desconocida.
- [ ] 5.2 Aviso de instalación con el texto de responsabilidad, la casilla "Entiendo", el enlace a `docs/politicas-mods.md` y la lista de archivos con visor de solo lectura. Verificar que sin la casilla no se instala nada y que abrir un `.js` no lo ejecuta.
- [ ] 5.3 Cargar cada mod con `import()` desde el protocolo y una `api` propia que anota lo que registra, con `try/catch` en la carga y en cada oyente. Verificar con un mod de prueba que lanza un error al iniciar: la app abre, el mod queda apagado y se ve el error.
- [ ] 5.4 API v1: eventos de agentes y pestañas, paneles laterales, comandos de paleta, atajos, avisos, abrir pestañas y datos propios en `datos/mods-datos/<id>.json`. Verificar con un mod de ejemplo que usa cada función y que otro mod no ve sus datos.
- [ ] 5.5 Ajustes → Mods: activar y desactivar sin reiniciar (limpiando lo registrado y reimportando con `?v=n`), ver errores y quitar, preguntando por los datos. Verificar que al apagar el mod de ejemplo desaparecen su panel y su atajo.
- [ ] 5.6 Modo seguro: argumento `--modo-seguro`, botón en Ajustes que reinicia en ese modo, marca de inicio en `datos/inicio.json` con entrada automática tras dos cierres seguidos, y aviso visible. Verificar con el argumento y simulando dos cierres al iniciar.
- [ ] 5.7 Escribir `docs/mods.md` (API, ejemplo y cómo revisar un mod antes de instalarlo) y `docs/politicas-mods.md`, sumar el mod de ejemplo a `ejemplos/` y los textos a `src/i18n.ts`. Verificar que el ejemplo se instala siguiendo la guía tal como está escrita.

## 6. Integración

- [ ] 6.1 Correr los chequeos del CI (fmt, clippy, tests de Rust, `tsc` y build) y probar en la app, con un layout con escena y un mod activos a la vez, que cambiar de layout, apagar el mod y abrir en modo seguro funcionan juntos.
- [ ] 6.2 Extender `scripts/probar-mac.py` para que instale el layout y el mod de ejemplo y compruebe por MCP que la app sigue respondiendo, y verificar que el trabajo de macOS del CI pasa.
- [ ] 6.3 Sumar al CHANGELOG la sección de layouts, escenas y mods, y verificar que las notas del release salen bien con `scripts/publicar.ps1`.

## Workflow follow-up

- Archivar el cambio cuando esté implementado y probado.
- Abrir el cambio de la galería en la web (cuentas, estrellas, reacciones, MahzzStars y niveles).
