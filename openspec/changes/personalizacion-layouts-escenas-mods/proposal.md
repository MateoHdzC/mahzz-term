# Proposal

## Why

Hoy MahzzTerm se personaliza con temas de colores, un logo y dos estilos de interfaz, pero no deja cambiar la disposición de la ventana ni sumar arte o funciones. Herdr mostró que eso atrae a una comunidad: más de 750 layouts y 1500 mods, como un pueblo pixel donde cada agente es un héroe. MahzzTerm ya conoce el estado exacto de Claude Code y Codex por sus hooks, así que tiene la base para hacerlo y diferenciarse.

## What Changes

- **Layouts**: paquetes sin código (JSON + CSS + imágenes) que cambian la disposición de la ventana (posición de pestañas y paneles laterales), los colores, las fuentes, el fondo y el estilo de los elementos. Se instalan desde un archivo, se eligen en Ajustes y se cambian con un atajo.
- **Escenas**: una sección opcional del layout que dibuja una zona animada. Tiene un fondo, un personaje por cada agente que cambia de imagen según su estado y lugares con acciones elegidas de una lista cerrada, como abrir una pestaña con Claude. Sigue sin ejecutar código del layout.
- **Mods**: paquetes con JavaScript que suman funciones (paneles, comandos, atajos, reacciones al estado de los agentes), con el mismo acceso que la app, como en Herdr. Antes de instalar se muestra un aviso con las políticas y los archivos del mod. Vienen apagados, se activan uno por uno y hay un modo seguro que abre la app sin mods.
- La galería en la web (cuentas de Google, estrellas, reacciones, MahzzStars y niveles de modder) **queda fuera** de este cambio y va en uno propio. Acá los paquetes se instalan desde un archivo local.

## Capabilities

### New Capabilities
- `layouts`: instalar, validar, elegir, cambiar y quitar layouts sin código, y qué partes de la ventana pueden cambiar.
- `escenas`: zona animada declarada dentro de un layout, con personajes por agente según su estado y lugares con acciones de una lista cerrada.
- `mods`: instalar, activar, desactivar y quitar mods con código, el aviso y las políticas antes de instalar, la API que reciben y el modo seguro.

### Modified Capabilities
- Ninguna: el proyecto todavía no tiene specs principales.

## Impact

- **Frontend** (`src/`): carga y aplicación de layouts (CSS con prefijo, variables de color, posición de pestañas), la zona de escena con sprites, la API de mods y su ciclo de vida, Ajustes → Apariencia con la lista de layouts y una sección nueva de Mods, y la paleta de comandos.
- **Backend** (`src-tauri/`): carpetas `datos/layouts/` y `datos/mods/`, instalación desde `.zip` o carpeta con validación (manifiesto, tipos y tamaños de archivo, rutas seguras), un protocolo propio para servir solo los archivos de paquetes instalados, el argumento de modo seguro y el registro de errores por mod.
- **Seguridad**: la CSP suma el protocolo de paquetes para imágenes, fuentes y, solo para mods activos, scripts. Los mods tienen el mismo acceso que la app, y eso se avisa y se acepta antes de instalar.
- **Docs**: `docs/funciones.md`, README y una guía para crear layouts, escenas y mods, con un ejemplo de cada uno.
- **Sin cambios que rompan nada**: sin layouts ni mods instalados, la app se ve y funciona igual que hoy.
