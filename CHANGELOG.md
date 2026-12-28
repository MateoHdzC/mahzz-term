# Cambios

Todas las versiones de MahzzTerm. Las fechas usan el formato año-mes-día.

## [Sin publicar]

### Agregado
- **Mapa de actividad.** Ajustes → Actividad muestra un cuadradito por día, como el de GitHub: cuantas más horas usás MahzzTerm, más color toma. Al elegir un día se ven sus horas, sus comandos y los que fallaron, y arriba están el tiempo total, la racha, tu mejor día y tu hora pico. Necesita la cuenta de Google: junta lo de todas tus computadoras. Los días anteriores se calculan con el historial. Se puede apagar o borrar.
- **Explicar un error con Mahzz-AI.** Los comandos que fallan muestran un botón que abre el copiloto con el comando y su error. Al tocar el nombre del modelo se elige cuál responde, y si un comando sugerido puede borrar cosas o bajar la seguridad, avisa y pide confirmar.

### Cambiado
- **La web se muda a [mahzzterm.dev](https://mahzzterm.dev).** El login con Google ahora pasa por `mahzzterm.dev/api`. Las versiones anteriores siguen funcionando con `mahzzterm.xyz`, que redirige a la web nueva.

### Corregido
- El autocompletado vuelve a sugerir bien después de `&&`. Antes tomaba el segundo `&` como si fuera el comando.

## [0.9.0] - 2026-12-09

### Agregado
- **MahzzTerm para macOS (beta).** Un solo instalador `.dmg` para Mac con Intel o Apple Silicon, desde macOS 11. Usa zsh con bloques de comandos, los atajos con Cmd, el menú de la app y el Llavero para los secretos, y se actualiza sola como en Windows. Es una beta: todavía no se probó en muchas Macs, así que puede tener fallas. La primera vez, macOS pide permiso para abrirla porque la app no está notarizada por Apple.
- **Mostrar en el Explorador.** El clic derecho de archivos y carpetas abre el Explorador de Windows (o Finder) con ese elemento seleccionado.
- Todos los botones con ícono muestran para qué sirven al pasar el cursor, con el estilo de la app.

### Cambiado
- La carpeta bajo el nombre de la pestaña muestra la carpeta madre y la actual, y en una conexión SSH, el servidor y su carpeta. Al pasar el cursor se ve la ruta completa.
- Duplicar pestaña ya no ocupa un botón en la barra: está en el clic derecho de la pestaña, en la paleta y en su atajo.

## [0.8.4] - 2026-12-03

### Agregado
- Las pestañas ahora muestran la carpeta de trabajo bajo el nombre, abreviada si es larga y actualizada con cada cd.

## [0.8.3] - 2026-12-02

### Cambiado
- **MahzzTerm pasa de MIT a GPL-3.0.** Quien distribuya una versión propia tiene que mantener el código disponible y dar crédito al autor. Los detalles están en `NOTICE.md`. Las versiones hasta la 0.8.2 conservan la licencia MIT.

### Agregado
- Ajustes → General muestra el autor y la licencia.

### Corregido
- Corregido: la integración con Windows ya no altera cómo se ejecutan los archivos .bat y .cmd.

## [0.8.2] - 2026-12-02

### Agregado
- **Abrir en MahzzTerm en ventana nueva.** El clic derecho de carpetas y discos suma esta opción al lado de «Abrir en MahzzTerm». Quien ya tenía activada la integración con Windows la recibe sola al abrir la app.

### Cambiado
- **Cada pestaña tiene sus propios archivos abiertos.** Al cambiar de pestaña, el visor de la derecha muestra los de esa terminal, o se esconde si no tiene. Se conservan el archivo activo y los cambios sin guardar. Al mover una pestaña a otra ventana, sus archivos van con ella, y al cerrarla pregunta por los que no guardaste.
- Las pestañas que no se ven ya no cambian de tamaño cuando se abre o se cierra un panel: se acomodan al volver a ellas.

### Corregido
- El visor ya no tapa la terminal al pasar de una ventana maximizada a una más chica: siempre le deja lugar.

## [0.8.1] - 2026-11-30

### Cambiado
- **Word, PowerPoint y Excel se ven como en Office.** Si la PC tiene Microsoft Office o LibreOffice, los .docx, .doc, .rtf, .odt, .pptx, .ppt y .odp se convierten por atrás a PDF (de solo lectura y con las macros apagadas) y se ven exactos: páginas, fuentes, imágenes y diapositivas. Sin Office, los .docx se dibujan como páginas de Word. Las planillas se ven como en Excel, con letras de columna, números de fila y cuadrícula.

## [0.8.0] - 2026-11-30

### Agregado
- **Nueva identidad visual.** La barra lleva un degradé con el color del logo y la pestaña activa brilla. Cada comando es una tarjeta con su línea de color, las etiquetas de carpeta, rama y tiempo, y el código de error en rojo. Los paneles laterales, Ajustes, los menús y los diálogos comparten el mismo estilo y entran con animación. La interfaz usa la fuente Inter, incluida en la app. Si Windows tiene activado reducir las animaciones, se respeta. Quien prefiera el aspecto anterior lo vuelve a poner en Ajustes → Apariencia → **Estilo de la interfaz** → Clásico.
- **Tema MahzzTerm claro**, de fábrica en Ajustes → Temas. Como el oscuro, toma el color del logo elegido.
- **Estado exacto de Claude Code y Codex.** Con un clic en Ajustes → General, MahzzTerm se conecta a los hooks de Claude Code y al aviso de Codex. El panel de agentes deja de adivinar mirando la pantalla: muestra qué herramienta está usando el agente (por ejemplo `Bash: npm install`), cuándo pide permiso y con qué mensaje terminó. Si el agente se interrumpe, a los 15 segundos vuelve solo a «esperando».
- **Aprobar o rechazar desde el panel de agentes.** Cuando Claude Code pide permiso, aparecen los botones Aprobar y Rechazar, sin tener que ir a su pestaña.
- **Consumo por sesión de Claude Code:** tokens usados y cuánto costaría por API, según el modelo.

### Seguridad
- **Ctrl+clic en una ruta ya no ejecuta programas.** MahzzTerm se niega a abrir .exe, .bat, .ps1, .lnk y otros ejecutables, y solo abre direcciones web http o https.
- **La vista previa ya no sirve archivos ocultos** como `.env` o `.git/`, ni sigue accesos directos que salen del proyecto.
- **Los logs tapan los secretos** (API keys, tokens, JWT, contraseñas) antes de guardarse.
- **Mahzz-AI exige https** para la API, salvo en esta PC.
- Los secretos, la cuenta y la config de Mahzz-AI se guardan sin riesgo de corromperse si se corta la luz.
- Dependencias con avisos de seguridad actualizadas y GitHub Actions fijadas a una versión exacta.
- **El login con Google ya no lleva el secret dentro de la app.** Ahora pasa por un backend propio en `mahzzterm.xyz/api` (carpeta `servidor/`), que es el único que conoce el secret. La app recibe un código de un solo uso protegido con PKCE. Quien tenía la sesión iniciada con una versión anterior tiene que volver a entrar una vez.

### Corregido
- **Arrastrar pestañas a veces dejaba un hueco en la barra.** Al reordenar, la pestaña agarrada podía perder el mouse: el soltar no llegaba y quedaba corrida fuera de la vista. Ahora se acomodan las otras a su alrededor y, si igual pierde el mouse (por ejemplo con Alt+Tab), vuelve a su lugar.

## [0.7.1] - 2026-11-25

### Corregido
- **El logo elegido no aparecía en la barra de tareas si MahzzTerm estaba anclada.** Windows dibuja el botón anclado con el icono del acceso directo, no con el de la ventana. Ahora MahzzTerm también cambia el icono de sus accesos directos (el anclado, el del menú Inicio y el del escritorio) y, como Windows guarda en caché el botón anclado, ofrece reiniciar el Explorador para verlo al momento.

## [0.7.0] - 2026-11-25

### Agregado
- **El panel de agentes reconoce los agentes instalados con npm.** Claude Code, Codex, Gemini CLI, Qwen Code, Copilot CLI, Amp, Crush y opencode instalados con `npm i -g` (o corridos con `npx`) corren como `node`, y antes no aparecían en el panel ✦ ni avisaban al terminar. Ahora MahzzTerm mira qué paquete está corriendo y los muestra con su nombre.
- **Elegí el logo de MahzzTerm.** En Ajustes → Apariencia → **Logo** hay cinco logos nuevos (Azul, Océano, Esmeralda, Hielo y Aurora) además del Clásico. Cambia el de la barra de la app y el icono de la ventana en la barra de tareas y en Alt+Tab.
- **Los colores siguen al logo.** Con el tema MahzzTerm, el acento de la app (botones, bordes, selección y resaltados) y el tinte de los paneles toman el color del logo elegido en vez de ser siempre violetas. Los temas propios mantienen sus colores.

## [0.6.7] - 2026-11-25

### Corregido
- **Los desplegables de Ajustes no mostraban sus opciones** (idioma, fuente, cursor, posición de las pestañas y tema): la lista se abría transparente por las ventanas sin borde de la app. Ahora usan un menú propio que se ve encima de Ajustes, marca la opción actual y funciona con el teclado.

## [0.6.6] - 2026-11-24

### Corregido
- **Arrastrar una pestaña a otra ventana ya no la pierde.** Antes se borraba de la ventana original antes de que la nueva terminara de abrir: si tardaba o fallaba, la pestaña desaparecía y la ventana quedaba vacía. Ahora se suelta recién cuando la ventana nueva la tomó; si no arranca en 20 segundos, la pestaña vuelve y la ventana vacía se cierra.

### Cambiado
- Con una sola pestaña, arrastrarla fuera de la ventana mueve la ventana entera, como en Chrome.
- Mientras arrastrás una pestaña fuera de la ventana, se marca para mostrar que al soltar se abre aparte.

## [0.6.5] - 2026-11-24

### Agregado
- **Duplicar pestaña:** abre otra terminal en la misma carpeta y con el mismo color. Está en el botón al lado del «+», en el clic derecho de la pestaña y en `Ctrl+Shift+U`.
- **El color de la pestaña tiñe la ventana:** las carpetas del árbol de archivos, la carpeta y la rama de cada bloque, la ruta del editor y los resaltados toman el color de la pestaña activa, y cada bloque lleva una línea de ese color a la izquierda. Los errores siguen en rojo.
- **Mahzz-AI se instala solo.** Si falta el modelo, MahzzTerm lo ofrece una vez al iniciar y después en el panel, con **Instalar ahora**: lo baja con barra de progreso y se puede cancelar. Si falta Ollama, ofrece descargarlo.

### Corregido
- **Shift+Enter dentro de programas interactivos** (Claude Code, Codex, etc.) ahora es un salto de línea en vez de enviar el mensaje: manda `ESC + Enter`, como VS Code y Windows Terminal.

## [0.6.4] - 2026-11-24

### Corregido
- Quien ya usaba MahzzTerm nunca veía la pregunta para sumarlo al Explorador de Windows, porque solo aparecía en el primer uso, y se quedaba sin «Abrir en MahzzTerm» ni «Abrir con». Ahora se pregunta una vez al abrir.
- Una copia de MahzzTerm instalada en otro lugar (por ejemplo una de prueba) ya no puede borrar la integración con Windows de la copia que está registrada.

## [0.6.3] - 2026-11-24

### Corregido
- El icono de «Abrir en MahzzTerm» y de «Abrir con» ahora funciona aunque la carpeta de tu usuario tenga espacios. Las instalaciones que ya tenían la integración la vuelven a registrar solas.

### Cambiado
- **La integración con el Explorador de Windows se pregunta.** Viene apagada y aparece como paso en el primer uso. También se prende o apaga en Ajustes → General.
- **Búsqueda de actualizaciones apagable** en Ajustes → General → **Buscar actualizaciones sola**.

### Agregado
- Release compilado en GitHub Actions, listo para firmarse con SignPath Foundation (ver `docs/firma.md`).

## [0.6.2] - 2026-11-24

### Agregado
- **Mahzz-AI ya funciona con su modelo propio.** Si tenés `mahzz` instalado en Ollama, el panel lo usa directo. Si no, te muestra el comando para bajarlo (`ollama pull dkdidmateo/mahzz`) con botones para copiarlo o mandarlo a la terminal.
- **Mahzz-AI con tu API key.** Desde el botón de ajustes del panel podés usar cualquier API compatible con OpenAI (OpenAI, OpenRouter, Groq, DeepSeek, LM Studio…). La key se guarda cifrada con tu usuario de Windows y nunca vuelve a la interfaz.
- **Abrir en MahzzTerm desde el Explorador.** Clic derecho en una carpeta, en el fondo de una carpeta o en un disco → **Abrir en MahzzTerm** abre una pestaña ahí. Si MahzzTerm ya está abierta, la pestaña se suma a esa ventana y la trae al frente. En Windows 11 está en «Mostrar más opciones».
- **MahzzTerm en «Abrir con».** Aparece como recomendado para Markdown, texto y código, y como opción para cualquier otro archivo, que se abre en el visor. No le saca a nadie el programa por defecto: cuando Windows te pregunte con qué abrir un archivo, MahzzTerm está en la lista. Se apaga en Ajustes → General → **Integración con Windows** y el desinstalador lo borra.

### Cambiado
- Mahzz-AI ya no usa un modelo provisorio: solo responde con el modelo propio instalado o con la API que configures.

## [0.6.1] - 2026-11-22

### Cambiado
- **Mahzz-AI ahora es una ventanita flotante.** Aparece chica abajo a la derecha: se mueve arrastrándola del encabezado y se agranda o achica desde cualquier borde o esquina. Con el botón del encabezado (o doble clic en él) se ancla al costado derecho y vuelve a flotar. Recuerda el modo, la posición y el tamaño.

### Corregido
- El panel de Mahzz-AI aparecía a la izquierda de la terminal en vez de a la derecha.

## [0.6.0] - 2026-11-22

### Agregado
- **Mahzz-AI, el copiloto de MahzzTerm** (vista previa). Un panel a la derecha, con su botón en la barra o con `Ctrl+Shift+M`, para charlar con una IA que corre en tu PC con Ollama. Ve el último comando de la terminal (su salida y su código de error) si dejás prendido el chip **Último comando**, así le podés preguntar por qué falló algo sin copiar nada. Las respuestas aparecen mientras las escribe, con su razonamiento plegable, y cada bloque de código trae **Copiar** y **A la terminal** (lo escribe sin ejecutarlo).
- El modelo de Mahzz-AI todavía no se puede descargar: si no está instalado, el panel lo avisa y lleva a la página de Mahzz-AI en mahzzterm.xyz.

## [0.5.2] - 2026-11-21

### Cambiado
- **Instalador con la identidad de MahzzTerm**: panel lateral y encabezado propios con el logo, ícono de MahzzTerm y textos en español (o en inglés, según el idioma de Windows).
- **Datos del ejecutable**: en Propiedades → Detalles y en "Aplicaciones instaladas" ahora figuran el nombre, la descripción, el autor, el copyright y la web.

## [0.5.1] - 2026-11-21

### Cambiado
- **Aviso de actualizaciones más cómodo.** MahzzTerm busca versiones nuevas al abrirse y **cada 6 horas** mientras está abierta. Cuando hay una, avisa con una **notificación de Windows** (una sola vez por versión) y deja un puntito verde en el botón de Ajustes, sin cartel que interrumpa. En Ajustes → General aparece **Actualizar a X**, que la instala y reinicia la app.

## [0.5.0] - 2026-11-20

### Agregado
- **Instalador y actualizaciones automáticas.** MahzzTerm se instala con `MahzzTerm-setup.exe` desde los releases de GitHub. Al abrirse se fija si hay una versión nueva y ofrece instalarla; también se puede buscar desde Ajustes → General. Las actualizaciones vienen firmadas y la app rechaza las que no coinciden con su clave.
- **Tareas en paralelo para agentes (worktrees).** Desde el panel de agentes (✦), "Nueva tarea en paralelo" crea una copia de trabajo de git aparte con su propia rama (`mahzz/<nombre>`), abre una pestaña ahí y arranca al agente con las instrucciones. Varias tareas pueden avanzar a la vez sin pisarse. Cada tarea se puede abrir, **unir** a tu rama (guarda lo que dejó el agente en un commit) o **descartar**.
- **Búsqueda en todos los logs** (`Ctrl+Shift+F`): busca en los comandos y en sus salidas de cualquier pestaña, de los últimos 30 días, con filtro de solo errores.
- **Los bloques sobreviven al reabrir**: al restaurar o reanudar una sesión, cada panel vuelve con sus últimos 30 bloques.
- Herramientas MCP nuevas: `buscar_logs`, `nueva_tarea`, `listar_tareas`, `unir_tarea` y `descartar_tarea`.

## [0.4.0] - 2026-11-20

### Agregado
- **MCP para que una IA controle la terminal.** `MahzzTerm.exe --mcp` es un servidor MCP: Claude Code (u otra IA compatible) puede ver las pestañas y paneles, leer los bloques con su salida y código de error, leer la pantalla en vivo (logs de un servidor, la pantalla de otro agente), ejecutar comandos y recibir el resultado, mandar teclas a programas interactivos, abrir, dividir, cerrar y renombrar pestañas, ver el estado de los agentes, leer el historial y abrir archivos en el visor. Si MahzzTerm no está abierta, la abre sola.
- En Ajustes → General: interruptor **Control por IA (MCP)** y botón **Conectar con Claude Code**, que copia el comando para registrarlo.

### Cambiado
- El nombre pasa a ser **MahzzTerm** (antes MazzTerm).

## [0.3.0] - 2026-11-19

### Agregado
- **Vista web de HTML, como Live Server**: los `.html` se abren en el visor mostrando la página como en el navegador, con un botón para alternar entre **Web** y **Código**. Un servidor local (solo en `127.0.0.1`) sirve todo el proyecto (la raíz del repo de git o la carpeta con `package.json`), así cargan el CSS, el JS y las imágenes aunque estén en otras carpetas, con rutas que empiezan con `/`, módulos de JS y `fetch`. La página se recarga sola cuando cambia el HTML o cualquier archivo que haya cargado. Corre aislada y no puede leer nada fuera del proyecto.
- **Pestañas a un costado**: en Ajustes → Apariencia → "Posición de las pestañas" se elige Arriba, A la izquierda o A la derecha. Al costado se reordenan arrastrando hacia arriba o abajo.
- **Visor y editor de archivos** en un panel lateral que se agranda arrastrando su borde. Un clic en un archivo del árbol lo abre en una pestaña.
  - Código con colores según el lenguaje, números de línea, búsqueda y plegado. Se edita ahí mismo y se guarda con el botón **Guardar** o `Ctrl+S`. Respeta los finales de línea y la marca BOM del archivo.
  - Los cambios sin guardar se marcan con un punto en la pestaña. Al cerrar la pestaña o la ventana, pregunta qué hacer.
  - Si el archivo cambia en el disco (por ejemplo, lo edita un agente), se recarga solo; si tenías cambios sin guardar, avisa antes de pisarlos.
  - Markdown renderizado con botón **Editar / Vista**; imágenes, video, audio y PDF; Excel, ODS y CSV como tabla con una pestaña por hoja; Word (.docx) como documento.
- **Manejo de archivos como en VS Code** en el panel de archivos: menú de clic derecho, renombrar en el lugar (F2), crear archivos y carpetas, mandar a la papelera de Windows (Supr), cortar, copiar y pegar (Ctrl+X/C/V) y arrastrar para mover (con Ctrl, copiar). Soltar un archivo sobre la terminal escribe su ruta.

### Cambiado
- **Menos memoria RAM**: WebView2 corre la red y la GPU dentro del proceso principal (de 6 procesos a 4) y usa un heap de JavaScript más chico. Con la ventana minimizada, oculta o sin usar más de 30 segundos, pasa a modo de memoria baja. Las librerías del visor se cargan recién al abrir ese tipo de archivo.
- Clic en un archivo del árbol ahora lo abre en el visor. Para mandar su ruta a la terminal, usá el clic derecho o arrastralo a la terminal.

## [0.2.0] - 2026-11-19

### Agregado
- **Panel de agentes activos** (botón ✦, `Ctrl+Shift+A`, `mahzz --agentes`). Lista los agentes que corren en la ventana (Claude Code, Codex, Gemini CLI, Aider, opencode y otros) con su estado: trabajando, esperando o "te necesita". Al hacer clic te lleva a su pestaña. Si un agente trabajó al menos 10 segundos y termina mientras mirás otra cosa, avisa con una notificación de Windows y pone en ámbar el punto de la pestaña.
- **Revisión de cambios** (`Ctrl+Shift+G`, `mahzz --cambios`). Panel a la derecha con los archivos cambiados del repositorio git, el diff de cada uno con números de línea y botones para aceptar (`git add`) o revertir. Revertir pide confirmación. Mientras está abierto se actualiza cada 3 segundos, porque los agentes cambian archivos sin terminar un comando.
- **Historial de sesiones** y el comando `mahzz --resume`. Cada ventana principal se guarda como una sesión, con sus pestañas, divisiones, carpetas, colores y nombres. `mahzz --resume` abre un selector y `mahzz --resume 2` abre directo la segunda más reciente. Se guardan las últimas 30 y se ocultan las repetidas.
- Al reabrir una sesión, el panel que tenía Claude Code queda con `claude --continue` escrito, listo para ejecutar.
- El comando `mahzz` dentro de la terminal, con su ayuda (`mahzz --help`).
- Acciones nuevas en la paleta de comandos: "Revisar cambios", "Ver agentes activos" y "Reanudar una sesión anterior".

### Corregido
- **La sesión de Google se perdía al cerrar la app o reiniciar la PC.** Los datos se guardaban en una carpeta `datos` junto al ejecutable, así que cada forma de abrir MahzzTerm (desarrollo, release, instalador) tenía su propia carpeta y no veía la sesión de las otras. Ahora todo vive en `%LOCALAPPDATA%\com.mahzz.mahzzterm\datos`, y la primera vez se copia lo que había en la carpeta vieja, sin pisar nada.

## [0.1.0] - 2026-11-18

### Agregado
- Primera versión: PowerShell 7 real con bloques de comandos, editor con sintaxis y autocompletado, pestañas y paneles, SSH con bloques remotos, temas, atajos, secretos cifrados, idiomas y sincronización opcional con Google Drive.
