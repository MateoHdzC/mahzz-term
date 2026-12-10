# Design

## Context

- Los temas viven en `datos/temas/*.json` (carpeta de `carpeta_datos` en `src-tauri/src/datos.rs`) y se aplican desde `src/temas.ts` con 8 variables CSS (`--fondo`, `--acento`, etc.) y 16 colores ANSI. Ajustes ya tiene `posicionPestanas` (arriba, izquierda, derecha) y `estilo` (carácter, clásico).
- El estado de los agentes sale de `src/agentes.ts` con tres valores: `trabajando`, `esperando` y `atencion`. Para Claude Code y Codex llega por hooks (`src-tauri/src/ganchos.rs`), y para el resto se adivina mirando la pantalla.
- La CSP de `tauri.conf.json` permite scripts solo de la app (`default-src 'self'`), imágenes de `'self' data: blob:` y estilos inline. No hay protocolos propios registrados.
- No hay ninguna dependencia para leer `.zip`.
- Motivación y alcance en proposal.md. Comportamiento esperado en `specs/layouts`, `specs/escenas` y `specs/mods`.

## Goals / Non-Goals

**Goals:**
- Un formato de paquete simple, que se pueda escribir a mano, con validación que explique el error.
- Que layouts y escenas nunca ejecuten código del paquete.
- Que los mods se puedan apagar y quitar sin reiniciar, y que uno roto no rompa la app.

**Non-Goals:**
- Galería en la web, cuentas, estrellas y niveles: van en otro cambio.
- Encerrar los mods en una caja con permisos: se decidió el modelo de Herdr, con acceso completo y aviso.
- Editor visual de layouts dentro de la app.
- Sincronizar layouts y mods por Google Drive. Se puede sumar después, porque viven en `datos/`.

## Decisions

### 1. Paquetes en carpetas dentro de `datos/`
Cada layout se instala en `datos/layouts/<id>/` y cada mod en `datos/mods/<id>/`. Los datos propios de un mod van en `datos/mods-datos/<id>.json`, aparte, para que quitar el mod pueda conservarlos.
- *Alternativa*: un solo archivo por paquete con todo adentro. Se descartó porque las imágenes y las fuentes pesan, y servirlas desde una carpeta es más simple.

### 2. Instalar y validar en Rust, con el crate `zip`
Rust abre el `.zip` (o recorre la carpeta), valida **antes de extraer** (rutas sin `..` ni absolutas, extensiones permitidas, tamaño total y por archivo, manifiesto con campos obligatorios, archivos que la escena nombra) y recién ahí copia todo a una carpeta temporal que renombra a la final. Si algo falla, no queda nada a medias.
- *Alternativa*: usar `tar.exe` o `unzip` del sistema. Se descartó porque no deja validar antes de extraer y cambia entre Windows y macOS.
- Se suma la dependencia `zip`, con solo la compresión deflate.

### 3. Protocolo propio para servir paquetes
Se registra un protocolo `mahzz-paquete` (en Windows se ve como `http://mahzz-paquete.localhost/...`) que sirve solo archivos de paquetes instalados, normalizando la ruta para que no salga de su carpeta. A los archivos `.js` los sirve solo si son de un mod activo. La CSP suma ese origen en `img-src`, `font-src`, `style-src` y `script-src`.
- *Alternativa*: convertir todo a `data:` o `blob:` desde TypeScript. Se descartó porque copia los archivos en memoria y complica las fuentes y los sprites grandes.
- Como la CSP no permite otros orígenes, un `url(https://...)` en el CSS de un layout no carga, y eso cumple el requisito de no conectarse a internet sin filtrar el CSS a mano.

### 4. El layout se monta sobre los ajustes, no los reemplaza
`layout.json` tiene secciones opcionales: `disposicion` (posición de pestañas y paneles), `colores` (las 8 claves de `Tema` + `ansi`), `fuentes`, `fondo`, `css` (ruta a un archivo) y `escena`. Al aplicarlo se combina con los ajustes del usuario: lo que el layout no trae queda como estaba. El CSS se inyecta en un `<style>` con id propio, después de los estilos de la app, reescribiendo los `url()` relativos al protocolo. "Por defecto" significa ningún layout.
- *Alternativa*: que el layout sea un tema más. Se descartó porque un tema solo tiene colores y el layout ordena la ventana.

### 5. Controles que el CSS no puede bloquear
El atajo por defecto para cambiar de layout es `Ctrl+Shift+L` (`Cmd+Shift+L` en Mac), igual que en Herdr y libre en `src/atajos.ts`. Ese atajo, el de la paleta y el de modo seguro se manejan en el teclado (`src/atajos.ts`), y el CSS no los puede tapar. La paleta y los avisos se dibujan en la *top layer* (`popover`), así que siempre quedan arriba. Como último recurso está `--modo-seguro`.

### 6. Escena con DOM y CSS, no con canvas
La escena es un contenedor con el fondo y elementos absolutos para lugares y personajes. Los sprites por cuadros se animan con `background-position` y `steps()`, y `prefers-reduced-motion` los deja en el primer cuadro. Así los tooltips (`src/tooltips.ts`), los clics y la accesibilidad funcionan sin código extra.
- *Alternativa*: canvas o una librería de juegos. Se descartó porque para sprites quietos o en bucle no hace falta, y obliga a hacer a mano los clics y los tooltips.
- **Ubicación de los personajes**: cada lugar puede tener `programas` (por ejemplo `["claude"]`). El personaje de un agente aparece en el primer lugar que acepta su programa, o en una franja libre si ninguno lo acepta. Varios agentes en un lugar se ponen uno al lado del otro.
- **Acciones**: una lista cerrada en TypeScript (`abrir-claude`, `abrir-codex`, `abrir-gemini`, `abrir-shell`, `panel-agentes`, `revisar-cambios`, `paleta`). La validación de Rust usa la misma lista, compartida en un JSON del repo.

### 7. Un solo canal de eventos de agentes
`src/agentes.ts` emite un evento `mahzz:agente` con `{ id, programa, pestana, panel, estado, anterior }` cada vez que un agente aparece, cambia o se cierra. La escena, los anuncios y la API de mods lo escuchan, y no leen el estado por su cuenta.

### 8. Mods como módulos ES con una API por mod
Cada mod se carga con `import()` desde el protocolo y exporta `activar(api)`, que puede devolver una función para desactivarlo. La `api` se crea por mod y anota lo que el mod registra (paneles, comandos, atajos, oyentes) para borrarlo solo al apagarlo, aunque el mod no limpie nada. Cada llamada del mod y cada oyente va en `try/catch` y los errores se guardan por mod.
- Un módulo ES no se puede descargar de la memoria. Al apagarlo se limpia lo registrado, y al volver a activarlo se importa con `?v=<n>` para que corra de nuevo.
- Como corre en la misma página, el mod puede usar todo lo que usa la app. Eso es lo aceptado y lo que dice el aviso.
- *Alternativa*: un `iframe` aislado con permisos. Se dejó para más adelante, si la galería crece.

### 9. Modo seguro y cierres al iniciar
Rust lee `--modo-seguro` junto a los demás argumentos (`integracion::leer_pedido`) y se lo pasa al frontend. Antes de cargar mods, el frontend marca `cargando` en `datos/inicio.json` y lo borra 10 segundos después de cargarlos. Si al abrir encuentra dos marcas seguidas sin borrar, entra en modo seguro y muestra qué mods estaban activos. En modo seguro no se aplica el layout activo, pero tampoco se borra la elección.

### 10. El aviso de los mods y sus políticas
El aviso se arma antes de extraer, con la lista de archivos que devuelve la validación de Rust. El visor de solo lectura reutiliza el de archivos (`src/visor.ts`) con el contenido en memoria. El texto completo de las políticas vive en `docs/politicas-mods.md` y también se muestra en la web.

## Risks / Trade-offs

- [Un mod malicioso puede robar datos o ejecutar comandos] → Aviso obligatorio, lista de archivos y visor antes de instalar, mods apagados por defecto, y documentación de cómo revisar un mod. Es el riesgo aceptado del modelo Herdr.
- [El CSS de un layout puede dejar la ventana inutilizable] → Atajos que el CSS no bloquea, paleta en la top layer y `--modo-seguro`.
- [La API de mods cambia y rompe mods viejos] → `mod.json` declara `apiVersion`. La app avisa si un mod pide una versión que no conoce y no lo carga.
- [Sprites grandes o muchos agentes vuelven lenta la escena] → Límite de 20 MB por layout, animación por CSS (la hace el navegador) y la escena se pausa cuando la ventana no se ve.
- [El protocolo propio sirve un archivo que no debería] → Normalizar la ruta, comprobar que el resultado siga dentro de la carpeta del paquete, y tests con `..`, rutas absolutas y enlaces.
- [`zip` suma tamaño al ejecutable] → Solo con la compresión deflate. Se mide el tamaño del instalador antes y después.

## Migration Plan

- Sin layouts ni mods, la app queda igual: no hace falta migrar datos.
- Si hay que volver atrás, borrar `datos/layouts/` y `datos/mods/` deja la app como antes. Los ajustes nuevos (`layoutActivo`, `modsActivos`) se ignoran si no existen.

## Open Questions

- La extensión de los paquetes: `.zip` común o una propia (`.mahzzlayout`, `.mahzzmod`) para abrirlos con doble clic. Se puede sumar después sin cambiar el formato de adentro.
