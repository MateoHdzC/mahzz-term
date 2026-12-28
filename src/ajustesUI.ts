import { invoke } from "@tauri-apps/api/core";
import { actualizacionPendiente, buscarActualizacion, instalarActualizacion } from "./actualizaciones";
import { borrarActividad } from "./actividad";
import { dibujarActividad } from "./actividadUI";
import { ajustes, cambiarAjustes, LOGOS, type Ajustes } from "./ajustes";
import { ACCIONES_EDITABLES, combinacionActual, combinacionDeEvento, textoAtajo } from "./atajos";
import { alCambiarCuenta, perfilActual } from "./cuenta";
import { abrirMenu, avisar, confirmar } from "./dialogos";
import { t } from "./i18n";
import { instalarLayout, listaLayouts, quitarLayout, usarLayout, vistaPrevia, type Layout } from "./layouts";
import { nombreLogo, rutaLogo } from "./logos";
import { borrarSecreto, listarSecretos } from "./secretos";
import {
  aplicarTema,
  borrarTema,
  CLAVES_COLOR,
  guardarTema,
  listaTemas,
  TEMA_MAHZZ,
  esTemaBase,
  temaActual,
  type ClaveColor,
  type Tema,
} from "./temas";
import { esMac } from "./sistema";

export type SeccionAjustes = "general" | "actividad" | "apariencia" | "temas" | "terminal" | "atajos" | "secretos";

export const SECCIONES: { id: SeccionAjustes; titulo: string }[] = [
  { id: "general", titulo: t("General") },
  { id: "actividad", titulo: t("Actividad") },
  { id: "apariencia", titulo: t("Apariencia") },
  { id: "temas", titulo: t("Temas") },
  { id: "terminal", titulo: t("Terminal") },
  { id: "atajos", titulo: t("Atajos") },
  { id: "secretos", titulo: t("Secretos") },
];

export const FUENTES = ["JetBrains Mono", "Cascadia Code", "Fira Code", "Consolas"];

const NOMBRES_COLOR: Record<ClaveColor, string> = {
  fondo: t("Fondo"),
  barra: t("Barra superior"),
  elevado: t("Menús"),
  borde: t("Bordes"),
  texto: t("Texto"),
  textoSuave: t("Texto secundario"),
  acento: t("Acento"),
  acentoClaro: t("Acento claro"),
};

function fila(etiqueta: string, control: HTMLElement, ayuda?: string): HTMLElement {
  const contenedor = document.createElement("div");
  contenedor.className = "ajuste";
  const textos = document.createElement("div");
  textos.className = "ajuste__textos";
  const titulo = document.createElement("label");
  titulo.textContent = etiqueta;
  textos.append(titulo);
  if (ayuda) {
    const detalle = document.createElement("div");
    detalle.className = "ajuste__ayuda";
    detalle.textContent = ayuda;
    textos.append(detalle);
  }
  control.setAttribute("aria-label", etiqueta);
  contenedor.append(textos, control);
  return contenedor;
}

function lista(opciones: [string, string][], valor: string, alCambiar: (valor: string) => void): HTMLButtonElement {
  let actual = valor;
  const desplegable = document.createElement("button");
  desplegable.type = "button";
  desplegable.className = "ajuste__control ajuste__desplegable";
  desplegable.setAttribute("aria-haspopup", "menu");
  const texto = document.createElement("span");
  const pintar = () => {
    texto.textContent = opciones.find(([clave]) => clave === actual)?.[1] ?? actual;
  };
  pintar();
  desplegable.append(texto);
  desplegable.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" /></svg>');
  desplegable.addEventListener("click", () => {
    const caja = desplegable.getBoundingClientRect();
    abrirMenu(
      caja.left,
      caja.bottom + 4,
      {
        ancho: caja.width,
        opciones: opciones.map(([clave, nombre]) => ({
          texto: nombre,
          marcada: clave === actual,
          accion: () => {
            if (clave === actual) return;
            actual = clave;
            pintar();
            alCambiar(clave);
          },
        })),
      },
      () => desplegable.focus(),
    );
  });
  return desplegable;
}

function interruptor(clave: keyof Ajustes): HTMLInputElement {
  const caja = document.createElement("input");
  caja.type = "checkbox";
  caja.className = "ajuste__interruptor";
  caja.checked = Boolean(ajustes()[clave]);
  caja.addEventListener("change", () => void cambiarAjustes({ [clave]: caja.checked }));
  return caja;
}

function numero(clave: keyof Ajustes, minimo: number, maximo: number): HTMLInputElement {
  const entrada = document.createElement("input");
  entrada.type = "number";
  entrada.className = "ajuste__control";
  entrada.min = String(minimo);
  entrada.max = String(maximo);
  entrada.value = String(ajustes()[clave]);
  entrada.addEventListener("change", () => {
    const valor = Math.min(maximo, Math.max(minimo, Number(entrada.value) || minimo));
    entrada.value = String(valor);
    void cambiarAjustes({ [clave]: valor });
  });
  return entrada;
}

function boton(texto: string, accion: () => void, clase = "boton"): HTMLButtonElement {
  const elemento = document.createElement("button");
  elemento.type = "button";
  elemento.className = clase;
  elemento.textContent = texto;
  elemento.addEventListener("click", accion);
  return elemento;
}

function filaActualizaciones(): HTMLElement {
  const nueva = actualizacionPendiente();
  if (nueva) {
    return fila(
      t("Actualización disponible"),
      boton(t("Actualizar a {0}", nueva.version), () => void instalarActualizacion(), "boton boton--principal"),
      t("Se descarga, se instala y MahzzTerm se reinicia."),
    );
  }
  return fila(
    t("Actualizaciones"),
    boton(t("Buscar ahora"), () => void buscarActualizacion()),
    t("MahzzTerm se fija sola al abrirse y cada 6 horas, y te avisa con una notificación."),
  );
}

function filaLicencia(): HTMLElement {
  return fila(
    t("Acerca de MahzzTerm"),
    boton(t("Ver licencia"), () => {
      void invoke("abrir_externo", { destino: "https://github.com/MateoHdzC/mahzz-term/blob/main/NOTICE.md" }).catch((error) =>
        avisar(String(error)),
      );
    }),
    t("© 2026 MateoHdzC. Software libre con licencia GPL-3.0, sin garantía. Podés compartirlo respetando sus condiciones."),
  );
}

async function copiarComandoMcp(): Promise<void> {
  const exe = await invoke<string | null>("ruta_ejecutable");
  if (!exe) return;
  const comando = `claude mcp add --scope user mahzzterm -- "${exe}" --mcp`;
  await navigator.clipboard.writeText(comando);
  avisar(t("Copiado: {0}", comando));
}

interface EstadoGanchos {
  claude: boolean;
  codex: "conectado" | "ocupado" | "no";
}

function filaGancho(agente: "claude" | "codex", titulo: string, descripcion: string): HTMLElement {
  const control = boton(t("Revisando…"), () => undefined);
  control.disabled = true;
  let conectado = false;
  const mostrar = (estado: EstadoGanchos) => {
    const valor = estado[agente];
    conectado = valor === true || valor === "conectado";
    control.disabled = valor === "ocupado";
    control.textContent = valor === "ocupado" ? t("Codex ya usa otro aviso") : conectado ? t("Desconectar") : t("Conectar");
    control.className = conectado ? "boton" : "boton boton--principal";
  };
  control.addEventListener("click", async () => {
    control.disabled = true;
    try {
      const estado = await invoke<EstadoGanchos>("conectar_ganchos", { agente, conectar: !conectado });
      mostrar(estado);
      avisar(conectado ? t("Listo: abrí {0} de nuevo para que tome el cambio", titulo) : t("Desconectado"));
    } catch (error) {
      control.disabled = false;
      avisar(String(error));
    }
  });
  void invoke<EstadoGanchos>("estado_ganchos").then(mostrar).catch(() => undefined);
  return fila(t("Estado exacto de {0}", titulo), control, descripcion);
}

function seccionGeneral(): HTMLElement[] {
  return [
    fila(
      t("Idioma"),
      lista(
        [["auto", t("Automático (según Windows)")], ["es", "Español"], ["en", "English"]],
        ajustes().idioma,
        (valor) => void cambiarAjustes({ idioma: valor as Ajustes["idioma"] }),
      ),
      t("El idioma se aplica al volver a abrir MahzzTerm."),
    ),
    fila(t("Restaurar pestañas al abrir"), interruptor("restaurarPestanas")),
    filaActualizaciones(),
    fila(
      t("Buscar actualizaciones sola"),
      interruptor("buscarActualizaciones"),
      t("Al abrirse y cada 6 horas consulta GitHub. No manda datos tuyos."),
    ),
    fila(
      t("Control por IA (MCP)"),
      interruptor("controlIA"),
      t("Deja que Claude Code y otras IAs usen la terminal: leer bloques y logs, ejecutar comandos y manejar pestañas."),
    ),
    fila(
      t("Conectar con Claude Code"),
      boton(t("Copiar comando"), () => void copiarComandoMcp()),
      t("Pegalo en una terminal: registra el MCP de MahzzTerm en Claude Code."),
    ),
    filaGancho(
      "claude",
      "Claude Code",
      t("Claude Code le avisa a MahzzTerm qué está haciendo: qué herramienta usa, cuándo pide permiso y cuándo terminó. Agrega hooks a ~/.claude/settings.json sin tocar los tuyos."),
    ),
    filaGancho(
      "codex",
      "Codex",
      t("Codex avisa cuando termina y con qué mensaje. Agrega «notify» a ~/.codex/config.toml."),
    ),
    fila(t("Avisar cuando termina un comando largo"), interruptor("avisarComandos")),
    fila(t("Segundos para avisar"), numero("segundosAviso", 5, 3600)),
    fila(t("Ventana desplegable"), interruptor("desplegableActivo"), t("Baja desde arriba de la pantalla con un atajo global.")),
    ...(esMac
      ? []
      : [
          fila(
            t("Integración con Windows"),
            interruptor("integracionWindows"),
            t("Suma «Abrir en MahzzTerm» al clic derecho de las carpetas y ofrece MahzzTerm en «Abrir con» para tus archivos. En Windows 11, el de las carpetas está en «Mostrar más opciones»."),
          ),
        ]),
    filaLicencia(),
  ];
}

async function seccionActividad(redibujar: () => void): Promise<HTMLElement[]> {
  const mapa = await dibujarActividad(lista);
  if (!perfilActual()) return [mapa];
  return [
    mapa,
    fila(
      t("Registrar mi actividad"),
      interruptor("registrarActividad"),
      t("Guarda cuánto tiempo usás MahzzTerm y cuántos comandos corrés, nunca cuáles. Queda en tu PC y en tu Google Drive."),
    ),
    fila(
      t("Borrar mi actividad"),
      boton(
        t("Borrar"),
        () =>
          void confirmar(
            t("¿Borrar toda tu actividad?"),
            t("Se borra de esta PC y de las demás donde uses tu cuenta. No se puede deshacer."),
            t("Borrar"),
          ).then(async (aceptado) => {
            if (!aceptado) return;
            await borrarActividad().catch((error) => avisar(String(error)));
            redibujar();
          }),
        "boton boton--peligro",
      ),
    ),
  ];
}

function selectorLogo(): HTMLElement {
  const grupo = document.createElement("div");
  grupo.className = "logos";
  grupo.setAttribute("role", "radiogroup");
  const botones = LOGOS.map((logo) => {
    const opcion = document.createElement("button");
    opcion.type = "button";
    opcion.className = "logos__opcion";
    opcion.setAttribute("role", "radio");
    opcion.title = nombreLogo(logo);
    opcion.setAttribute("aria-label", nombreLogo(logo));
    const imagen = document.createElement("img");
    imagen.src = rutaLogo(logo);
    imagen.alt = "";
    imagen.draggable = false;
    opcion.append(imagen);
    opcion.addEventListener("click", () => {
      for (const [indice, boton] of botones.entries()) boton.setAttribute("aria-checked", String(LOGOS[indice] === logo));
      void cambiarAjustes({ logo });
    });
    opcion.setAttribute("aria-checked", String(ajustes().logo === logo));
    return opcion;
  });
  grupo.append(...botones);
  return grupo;
}

function tarjetaLayout(layout: Layout | null, redibujar: () => void): HTMLElement {
  const activo = (layout?.id ?? "") === ajustes().layoutActivo;
  const tarjeta = document.createElement("div");
  tarjeta.className = "layout-tarjeta";
  tarjeta.toggleAttribute("data-activo", activo);

  const vista = document.createElement("div");
  vista.className = "layout-tarjeta__vista";
  const imagen = layout ? vistaPrevia(layout) : undefined;
  if (imagen) vista.style.backgroundImage = `url("${imagen}")`;
  if (layout?.colores?.fondo) vista.style.backgroundColor = layout.colores.fondo;

  const nombre = document.createElement("div");
  nombre.className = "layout-tarjeta__nombre";
  nombre.textContent = layout ? layout.nombre : t("Por defecto");
  const datos = document.createElement("div");
  datos.className = "layout-tarjeta__datos";
  datos.textContent = layout
    ? [layout.autor, layout.version ? `v${layout.version}` : ""].filter(Boolean).join(" · ")
    : t("Tus ajustes, sin layout");

  const acciones = document.createElement("div");
  acciones.className = "layout-tarjeta__acciones";
  const usar = boton(activo ? t("En uso") : t("Usar"), () => void usarLayout(layout?.id ?? "").then(redibujar));
  usar.disabled = activo;
  acciones.append(usar);
  if (layout) {
    acciones.append(
      boton(t("Quitar"), () => void quitarLayout(layout).then((quitado) => quitado && redibujar()), "boton boton--peligro"),
    );
  }
  tarjeta.append(vista, nombre, datos, acciones);
  return tarjeta;
}

function bloqueLayouts(redibujar: () => void): HTMLElement {
  const bloque = document.createElement("div");
  bloque.className = "ajuste ajuste--bloque";
  const encabezado = fila(
    t("Layout"),
    boton(t("Instalar desde .zip…"), () => void instalarLayout().then((instalado) => instalado && redibujar()), "boton boton--principal"),
    t("Un layout cambia colores, fuentes, fondo y la forma de la app. Se instala desde un .zip y no ejecuta código."),
  );
  encabezado.classList.add("ajuste--sin-borde");
  const grilla = document.createElement("div");
  grilla.className = "layouts-grilla";
  grilla.append(tarjetaLayout(null, redibujar), ...listaLayouts().map((layout) => tarjetaLayout(layout, redibujar)));
  bloque.append(encabezado, grilla);
  return bloque;
}

function seccionApariencia(redibujar: () => void): HTMLElement[] {
  return [
    bloqueLayouts(redibujar),
    fila(t("Logo"), selectorLogo(), t("Se ve en la barra de la app, la barra de tareas y Alt+Tab. Con el tema MahzzTerm, los colores de la app siguen al logo.")),
    fila(
      t("Estilo de la interfaz"),
      lista(
        [["caracter", t("Con carácter")], ["clasico", t("Clásico (anterior)")]],
        ajustes().estilo,
        (estilo) => void cambiarAjustes({ estilo: estilo as Ajustes["estilo"] }),
      ),
      t("Con carácter es el estilo nuevo, con el color del logo y animaciones. Clásico es el de las versiones anteriores."),
    ),
    fila(
      t("Fuente"),
      lista(FUENTES.map((fuente) => [fuente, fuente]), ajustes().fuente, (fuente) => void cambiarAjustes({ fuente })),
    ),
    fila(t("Tamaño de fuente"), numero("tamanoFuente", 10, 24)),
    fila(
      t("Cursor"),
      lista(
        [["bar", t("Barra")], ["block", t("Bloque")], ["underline", t("Subrayado")]],
        ajustes().cursor,
        (cursor) => void cambiarAjustes({ cursor: cursor as Ajustes["cursor"] }),
      ),
    ),
    fila(t("Cursor con parpadeo"), interruptor("parpadeo")),
    fila(
      t("Posición de las pestañas"),
      lista(
        [["arriba", t("Arriba")], ["izquierda", t("A la izquierda")], ["derecha", t("A la derecha")]],
        ajustes().posicionPestanas,
        (posicion) => void cambiarAjustes({ posicionPestanas: posicion as Ajustes["posicionPestanas"] }),
      ),
      t("A un costado entran más pestañas y se leen mejor los nombres."),
    ),
  ];
}

function seccionTerminal(): HTMLElement[] {
  return [
    fila(
      t("Líneas guardadas por pestaña"),
      lista(
        [["10000", "10.000"], ["50000", "50.000"], ["100000", "100.000"], ["0", t("Ilimitado")]],
        String(ajustes().scrollback),
        (valor) => void cambiarAjustes({ scrollback: Number(valor) }),
      ),
      t("Usar más líneas consume más memoria."),
    ),
    fila(t("Avisar antes de pegar varias líneas"), interruptor("avisarPegado")),
  ];
}

function seccionTemas(redibujar: () => void): HTMLElement[] {
  const tema = temaActual();
  const editable = !esTemaBase(tema.id);

  const elegir = lista(
    listaTemas().map((actual) => [actual.id, esTemaBase(actual.id) ? t(actual.nombre) : actual.nombre]),
    tema.id,
    (id) => void cambiarAjustes({ tema: id }).then(redibujar),
  );
  const acciones = document.createElement("div");
  acciones.className = "ajuste__acciones";
  acciones.append(
    elegir,
    boton(t("Duplicar"), () => {
      const id = `tema-${Date.now()}`;
      const copia: Tema = { ...structuredClone(tema), id, nombre: `${tema.nombre} 2` };
      void guardarTema(copia).then(() => cambiarAjustes({ tema: id })).then(redibujar);
    }),
  );
  if (editable) {
    acciones.append(
      boton(
        t("Eliminar"),
        () =>
          void confirmar(t("¿Eliminar este tema?"), tema.nombre, t("Eliminar")).then(async (aceptado) => {
            if (!aceptado) return;
            await borrarTema(tema.id);
            await cambiarAjustes({ tema: TEMA_MAHZZ.id });
            redibujar();
          }),
        "boton boton--peligro",
      ),
    );
  }
  const elementos = [fila(t("Tema"), acciones, editable ? undefined : t("Duplicá este tema para editar sus colores."))];
  if (!editable) return elementos;

  let temporizador = 0;
  const actualizar = () => {
    aplicarTema(tema);
    clearTimeout(temporizador);
    temporizador = window.setTimeout(() => void guardarTema(tema).then(() => cambiarAjustes({ tema: tema.id })), 250);
  };

  const nombre = document.createElement("input");
  nombre.className = "ajuste__control";
  nombre.value = tema.nombre;
  nombre.addEventListener("input", () => {
    tema.nombre = nombre.value;
    actualizar();
  });
  elementos.push(fila(t("Nombre del tema"), nombre));

  const selectorColor = (valor: string, etiqueta: string, alCambiar: (color: string) => void) => {
    const color = document.createElement("input");
    color.type = "color";
    color.className = "ajuste__color";
    color.value = valor;
    color.title = etiqueta;
    color.setAttribute("aria-label", etiqueta);
    color.addEventListener("input", () => {
      alCambiar(color.value);
      actualizar();
    });
    return color;
  };

  for (const clave of CLAVES_COLOR) {
    elementos.push(
      fila(NOMBRES_COLOR[clave], selectorColor(tema.colores[clave], NOMBRES_COLOR[clave], (color) => {
        tema.colores[clave] = color;
      })),
    );
  }
  const paleta = document.createElement("div");
  paleta.className = "ajuste__paleta";
  tema.ansi.forEach((valor, indice) => {
    paleta.append(selectorColor(valor, `ANSI ${indice}`, (color) => {
      tema.ansi[indice] = color;
    }));
  });
  elementos.push(fila(t("Colores de la terminal"), paleta));
  return elementos;
}

function seccionAtajos(redibujar: () => void): HTMLElement[] {
  const filas = ACCIONES_EDITABLES.map(({ accion, titulo }) => {
    const control = boton(textoAtajo(accion) ?? "-", () => {
      control.textContent = t("Presioná una combinación");
      const capturar = (evento: KeyboardEvent) => {
        evento.preventDefault();
        evento.stopPropagation();
        const combinacion = combinacionDeEvento(evento);
        if (!combinacion) return;
        window.removeEventListener("keydown", capturar, true);
        const ocupada = ACCIONES_EDITABLES.find(
          (otra) => otra.accion !== accion && combinacionActual(otra.accion) === combinacion,
        );
        if (ocupada) {
          avisar(t("Ese atajo ya lo usa: {0}", ocupada.titulo));
          redibujar();
          return;
        }
        void cambiarAjustes({ atajos: { ...ajustes().atajos, [accion]: combinacion } }).then(redibujar);
      };
      window.addEventListener("keydown", capturar, true);
    });
    return fila(titulo, control);
  });
  return [...filas, boton(t("Restablecer atajos"), () => void cambiarAjustes({ atajos: {} }).then(redibujar))];
}

async function seccionSecretos(redibujar: () => void): Promise<HTMLElement[]> {
  const elementos = [
    fila(
      t("Preguntar antes de guardar comandos con claves"),
      interruptor("preguntarSecretos"),
      t("Se guardan cifrados y solo tu usuario de Windows puede leerlos."),
    ),
  ];
  const secretos = await listarSecretos();
  if (secretos.length === 0) {
    const vacio = document.createElement("p");
    vacio.className = "ajuste__ayuda";
    vacio.textContent = t("Todavía no guardaste secretos.");
    elementos.push(vacio);
  }
  for (const secreto of secretos) {
    elementos.push(
      fila(
        secreto.nombre,
        boton(
          t("Eliminar"),
          () =>
            void confirmar(t("¿Eliminar este secreto?"), secreto.nombre, t("Eliminar")).then(async (aceptado) => {
              if (aceptado) await borrarSecreto(secreto.id);
              redibujar();
            }),
          "boton boton--peligro",
        ),
      ),
    );
  }
  return elementos;
}

export function abrirAjustes(inicial: SeccionAjustes, alCerrar: () => void): void {
  const dialogo = document.createElement("dialog");
  dialogo.className = "ajustes";

  const navegacion = document.createElement("nav");
  navegacion.className = "ajustes__nav";
  const contenido = document.createElement("div");
  contenido.className = "ajustes__contenido";
  let actual = inicial;

  const dibujar = async () => {
    const pedida = actual;
    navegacion.querySelectorAll("button").forEach((elemento) => {
      elemento.setAttribute("aria-current", String(elemento.dataset.seccion === actual));
    });
    const redibujar = () => void dibujar();
    const elementos =
      actual === "general" ? seccionGeneral()
      : actual === "actividad" ? await seccionActividad(redibujar)
      : actual === "apariencia" ? seccionApariencia(redibujar)
      : actual === "temas" ? seccionTemas(redibujar)
      : actual === "terminal" ? seccionTerminal()
      : actual === "atajos" ? seccionAtajos(redibujar)
      : await seccionSecretos(redibujar);
    if (pedida !== actual) return;
    const titulo = document.createElement("h2");
    titulo.className = "ajustes__titulo";
    titulo.textContent = SECCIONES.find((seccion) => seccion.id === actual)?.titulo ?? "";
    contenido.replaceChildren(titulo, ...elementos);
  };

  for (const seccion of SECCIONES) {
    const elemento = boton(seccion.titulo, () => {
      actual = seccion.id;
      void dibujar();
    }, "ajustes__seccion");
    elemento.dataset.seccion = seccion.id;
    navegacion.append(elemento);
  }
  navegacion.append(boton(t("Cerrar"), () => dialogo.close(), "ajustes__seccion ajustes__cerrar"));

  dialogo.append(navegacion, contenido);
  const dejarCuenta = alCambiarCuenta(() => {
    if (actual === "actividad") void dibujar();
  });
  dialogo.addEventListener("close", () => {
    dejarCuenta();
    dialogo.remove();
    alCerrar();
  });
  document.body.append(dialogo);
  dialogo.showModal();
  void dibujar();
}
