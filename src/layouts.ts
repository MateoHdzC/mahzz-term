import { invoke } from "@tauri-apps/api/core";
import { ajustes, cambiarAjustes } from "./ajustes";
import { avisar, confirmar } from "./dialogos";
import { t } from "./i18n";
import { esMac } from "./sistema";
import { CLAVES_COLOR, type ClaveColor, type Tema } from "./temas";

export interface FondoLayout {
  imagen?: string;
  color?: string;
  posicion?: string;
  tamano?: string;
}

export interface FuenteLayout {
  familia: string;
  archivo: string;
  tamano?: number;
}

export interface Decoracion {
  clase: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface EscenaLayout {
  imagen: string;
  ancho: number;
  alto: number;
  decoraciones: Decoracion[];
}

export interface Layout {
  id: string;
  nombre: string;
  autor?: string;
  version?: string;
  colores?: Partial<Record<ClaveColor, string>>;
  ansi?: string[];
  fondo?: FondoLayout;
  fuentes?: { interfaz?: FuenteLayout; terminal?: FuenteLayout };
  escena?: EscenaLayout;
  css?: string;
}

const ID_ESTILO = "mahzz-layout-css";
const CLASE_ESCENA = "layout-escena";
const BASE = esMac ? "mahzz-paquete://localhost" : "http://mahzz-paquete.localhost";
const COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const RUTA = /^(?!\/)(?!.*\.\.)[A-Za-z0-9_\-./ ]{1,200}$/;
const VALOR_CSS = /^[A-Za-z0-9%. -]{1,60}$/;
const FAMILIA = /^[A-Za-z0-9 _-]{1,40}$/;
const CLASE = /^[a-z0-9-]{1,30}$/;
const EXTENSION_FUENTE = /\.(woff2?|ttf|otf)$/i;
const MAX_DECORACIONES = 80;

let layouts: Layout[] = [];
let aplicado: string | null = null;
const fuentesCargadas = new Set<string>();

function urlArchivo(layout: Layout, ruta: string): string {
  return `${BASE}/layouts/${layout.id}/${ruta.split("/").map(encodeURIComponent).join("/")}`;
}

function numero(valor: unknown, minimo: number, maximo: number): number | undefined {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= minimo && valor <= maximo ? valor : undefined;
}

function limpiarFuente(cruda: FuenteLayout | undefined): FuenteLayout | undefined {
  if (!cruda || !FAMILIA.test(cruda.familia ?? "") || !RUTA.test(cruda.archivo ?? "")) return undefined;
  if (!EXTENSION_FUENTE.test(cruda.archivo)) return undefined;
  return { familia: cruda.familia, archivo: cruda.archivo, tamano: numero(cruda.tamano, 8, 40) };
}

function limpiarEscena(cruda: EscenaLayout | undefined): EscenaLayout | undefined {
  if (!cruda || !RUTA.test(cruda.imagen ?? "")) return undefined;
  const ancho = numero(cruda.ancho, 1, 20000);
  const alto = numero(cruda.alto, 1, 20000);
  if (!ancho || !alto) return undefined;
  const decoraciones = (Array.isArray(cruda.decoraciones) ? cruda.decoraciones : [])
    .slice(0, MAX_DECORACIONES)
    .flatMap((deco) => {
      const x = numero(deco?.x, -20, 120);
      const y = numero(deco?.y, -20, 120);
      const anchoDeco = numero(deco?.ancho, 0, 100) ?? 1;
      const altoDeco = numero(deco?.alto, 0, 100) ?? anchoDeco;
      return CLASE.test(deco?.clase ?? "") && x !== undefined && y !== undefined
        ? [{ clase: deco.clase, x, y, ancho: anchoDeco, alto: altoDeco }]
        : [];
    });
  return { imagen: cruda.imagen, ancho, alto, decoraciones };
}

function limpiar(crudo: Layout): Layout {
  const colores = Object.fromEntries(
    CLAVES_COLOR.filter((clave) => COLOR.test(String(crudo.colores?.[clave] ?? ""))).map((clave) => [
      clave,
      crudo.colores![clave],
    ]),
  );
  const ansi = Array.isArray(crudo.ansi) && crudo.ansi.length === 16 && crudo.ansi.every((c) => COLOR.test(c))
    ? crudo.ansi
    : undefined;
  const fondo = crudo.fondo
    ? {
        imagen: RUTA.test(crudo.fondo.imagen ?? "") ? crudo.fondo.imagen : undefined,
        color: COLOR.test(crudo.fondo.color ?? "") ? crudo.fondo.color : undefined,
        posicion: VALOR_CSS.test(crudo.fondo.posicion ?? "") ? crudo.fondo.posicion : undefined,
        tamano: VALOR_CSS.test(crudo.fondo.tamano ?? "") ? crudo.fondo.tamano : undefined,
      }
    : undefined;
  return {
    id: crudo.id,
    nombre: String(crudo.nombre).slice(0, 60),
    autor: typeof crudo.autor === "string" ? crudo.autor.slice(0, 60) : undefined,
    version: typeof crudo.version === "string" ? crudo.version.slice(0, 20) : undefined,
    colores,
    ansi,
    fondo,
    fuentes: {
      interfaz: limpiarFuente(crudo.fuentes?.interfaz),
      terminal: limpiarFuente(crudo.fuentes?.terminal),
    },
    escena: limpiarEscena(crudo.escena),
    css: typeof crudo.css === "string" && RUTA.test(crudo.css) && crudo.css.endsWith(".css") ? crudo.css : undefined,
  };
}

export async function cargarLayouts(): Promise<void> {
  try {
    layouts = (await invoke<Layout[]>("listar_layouts")).map(limpiar);
  } catch (error) {
    console.error("No se pudieron leer los layouts", error);
    layouts = [];
  }
}

export function listaLayouts(): readonly Layout[] {
  return layouts;
}

export function layoutActual(): Layout | null {
  const id = ajustes().layoutActivo;
  return id ? (layouts.find((layout) => layout.id === id) ?? null) : null;
}

export function conLayout(tema: Tema): Tema {
  const layout = layoutActual();
  if (!layout) return tema;
  return {
    ...tema,
    colores: { ...tema.colores, ...layout.colores },
    ansi: layout.ansi ?? tema.ansi,
  };
}

export function layoutConFondo(): boolean {
  const layout = layoutActual();
  return Boolean(layout?.fondo?.imagen || layout?.escena);
}

function fuenteLista(fuente: FuenteLayout | undefined): FuenteLayout | undefined {
  return fuente && fuentesCargadas.has(fuente.familia) ? fuente : undefined;
}

export function fuenteTerminal(): string {
  const propia = fuenteLista(layoutActual()?.fuentes?.terminal)?.familia ?? ajustes().fuente;
  return `"${propia}", "JetBrains Mono", Consolas, monospace`;
}

export function tamanoTerminal(): number {
  return fuenteLista(layoutActual()?.fuentes?.terminal)?.tamano ?? ajustes().tamanoFuente;
}

async function cargarFuentes(layout: Layout): Promise<void> {
  const pendientes = [layout.fuentes?.interfaz, layout.fuentes?.terminal].filter(
    (fuente): fuente is FuenteLayout => Boolean(fuente) && !fuentesCargadas.has(fuente!.familia),
  );
  await Promise.all(
    pendientes.map(async (fuente) => {
      try {
        const cara = new FontFace(fuente.familia, `url("${urlArchivo(layout, fuente.archivo)}")`);
        document.fonts.add(await cara.load());
        fuentesCargadas.add(fuente.familia);
      } catch (error) {
        console.error(`No se pudo cargar la fuente ${fuente.familia}`, error);
      }
    }),
  );
  const interfaz = fuenteLista(layout.fuentes?.interfaz);
  if (interfaz) document.documentElement.style.setProperty("--layout-fuente-interfaz", `"${interfaz.familia}"`);
}

function dibujarEscena(layout: Layout): void {
  const contenido = document.getElementById("contenido");
  const escena = layout.escena;
  if (!contenido || !escena) return;
  const capa = document.createElement("div");
  capa.className = CLASE_ESCENA;
  capa.setAttribute("aria-hidden", "true");
  const lienzo = document.createElement("div");
  lienzo.className = `${CLASE_ESCENA}__lienzo`;
  lienzo.style.setProperty("--escena-proporcion", String(escena.ancho / escena.alto));
  lienzo.style.backgroundImage = `url("${urlArchivo(layout, escena.imagen)}")`;
  const indices = new Map<string, number>();
  for (const deco of escena.decoraciones) {
    const indice = indices.get(deco.clase) ?? 0;
    indices.set(deco.clase, indice + 1);
    const elemento = document.createElement("div");
    elemento.className = `deco deco--${deco.clase}`;
    elemento.style.cssText = `--x:${deco.x};--y:${deco.y};--ancho:${deco.ancho};--alto:${deco.alto};--i:${indice}`;
    lienzo.append(elemento);
  }
  capa.append(lienzo);
  contenido.prepend(capa);
}

export async function aplicarLayout(): Promise<boolean> {
  const layout = layoutActual();
  if ((layout?.id ?? "") === aplicado) return false;
  aplicado = layout?.id ?? "";
  const raiz = document.documentElement;
  document.getElementById(ID_ESTILO)?.remove();
  document.querySelectorAll(`.${CLASE_ESCENA}`).forEach((capa) => capa.remove());
  for (const variable of [
    "--layout-fondo",
    "--layout-fondo-color",
    "--layout-fondo-posicion",
    "--layout-fondo-tamano",
    "--layout-fuente-interfaz",
  ]) {
    raiz.style.removeProperty(variable);
  }
  delete raiz.dataset.layoutFondo;
  if (!layout) {
    delete raiz.dataset.layout;
    return true;
  }
  raiz.dataset.layout = layout.id;
  const fondo = layout.fondo;
  if (fondo?.color) raiz.style.setProperty("--layout-fondo-color", fondo.color);
  if (fondo?.imagen && !layout.escena) {
    raiz.style.setProperty("--layout-fondo", `url("${urlArchivo(layout, fondo.imagen)}")`);
    if (fondo.posicion) raiz.style.setProperty("--layout-fondo-posicion", fondo.posicion);
    if (fondo.tamano) raiz.style.setProperty("--layout-fondo-tamano", fondo.tamano);
  }
  if (layoutConFondo()) raiz.dataset.layoutFondo = "";
  dibujarEscena(layout);
  if (layout.css) {
    const enlace = document.createElement("link");
    enlace.id = ID_ESTILO;
    enlace.rel = "stylesheet";
    enlace.href = `${urlArchivo(layout, layout.css)}?v=${Date.now()}`;
    document.head.append(enlace);
  }
  await cargarFuentes(layout);
  return true;
}

export async function usarLayout(id: string): Promise<void> {
  await cambiarAjustes({ layoutActivo: id });
}

export async function siguienteLayout(): Promise<void> {
  await cargarLayouts();
  aplicado = null;
  const ids = ["", ...layouts.map((layout) => layout.id)];
  const siguiente = ids[(ids.indexOf(ajustes().layoutActivo) + 1) % ids.length] ?? "";
  await usarLayout(siguiente);
  avisar(`${t("Layout")}: ${layoutActual()?.nombre ?? t("Por defecto")}`);
}

interface RevisionLayout {
  id: string;
  nombre: string;
  autor?: string;
  version?: string;
  descripcion?: string;
  archivos: { ruta: string; tamano: number }[];
  tamano: number;
  reemplaza: boolean;
}

export function vistaPrevia(layout: Layout): string | undefined {
  const imagen = layout.escena?.imagen ?? layout.fondo?.imagen;
  return imagen ? urlArchivo(layout, imagen) : undefined;
}

function tamanoLegible(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function mostrarRevision(revision: RevisionLayout): Promise<boolean> {
  return new Promise((resolver) => {
    const dialogo = document.createElement("dialog");
    dialogo.className = "dialogo dialogo--paquete";

    const titulo = document.createElement("h2");
    titulo.className = "dialogo__titulo";
    titulo.textContent = `${t("Instalar layout")}: ${revision.nombre}`;

    const datos = document.createElement("p");
    datos.className = "dialogo__mensaje";
    datos.textContent = [
      revision.autor ? `${t("Autor")}: ${revision.autor}` : "",
      revision.version ? `v${revision.version}` : "",
      `${revision.archivos.length} ${t("archivos")} · ${tamanoLegible(revision.tamano)}`,
    ].filter(Boolean).join(" · ");

    const elementos: HTMLElement[] = [titulo, datos];
    if (revision.descripcion) {
      const descripcion = document.createElement("p");
      descripcion.className = "dialogo__mensaje";
      descripcion.textContent = revision.descripcion;
      elementos.push(descripcion);
    }
    if (revision.reemplaza) {
      const aviso = document.createElement("p");
      aviso.className = "dialogo__mensaje dialogo__aviso";
      aviso.textContent = t("Ya tenés un layout con este id. Se va a reemplazar.");
      elementos.push(aviso);
    }

    const lista = document.createElement("ul");
    lista.className = "dialogo__archivos";
    for (const archivo of revision.archivos) {
      const item = document.createElement("li");
      const ruta = document.createElement("span");
      ruta.textContent = archivo.ruta;
      const tamano = document.createElement("span");
      tamano.textContent = tamanoLegible(archivo.tamano);
      item.append(ruta, tamano);
      lista.append(item);
    }
    const nota = document.createElement("p");
    nota.className = "dialogo__mensaje dialogo__nota";
    nota.textContent = t("Los layouts solo traen colores, fuentes, imágenes y CSS. No ejecutan código.");
    elementos.push(lista, nota);

    const cancelar = document.createElement("button");
    cancelar.type = "button";
    cancelar.className = "boton";
    cancelar.textContent = t("Cancelar");
    const aceptar = document.createElement("button");
    aceptar.type = "button";
    aceptar.className = "boton boton--principal";
    aceptar.textContent = revision.reemplaza ? t("Reemplazar") : t("Instalar");
    const acciones = document.createElement("div");
    acciones.className = "dialogo__acciones";
    acciones.append(cancelar, aceptar);
    dialogo.append(...elementos, acciones);

    let resultado = false;
    cancelar.addEventListener("click", () => dialogo.close());
    aceptar.addEventListener("click", () => {
      resultado = true;
      dialogo.close();
    });
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      resolver(resultado);
    });
    document.body.append(dialogo);
    dialogo.showModal();
    aceptar.focus();
  });
}

function mostrarError(mensaje: string): Promise<void> {
  return new Promise((resolver) => {
    const dialogo = document.createElement("dialog");
    dialogo.className = "dialogo";
    const titulo = document.createElement("h2");
    titulo.className = "dialogo__titulo";
    titulo.textContent = t("No se pudo instalar el layout");
    const texto = document.createElement("p");
    texto.className = "dialogo__mensaje";
    texto.textContent = mensaje;
    const cerrar = document.createElement("button");
    cerrar.type = "button";
    cerrar.className = "boton";
    cerrar.textContent = t("Cerrar");
    const acciones = document.createElement("div");
    acciones.className = "dialogo__acciones";
    acciones.append(cerrar);
    dialogo.append(titulo, texto, acciones);
    cerrar.addEventListener("click", () => dialogo.close());
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      resolver();
    });
    document.body.append(dialogo);
    dialogo.showModal();
    cerrar.focus();
  });
}

export async function instalarLayout(): Promise<boolean> {
  const ruta = await invoke<string | null>("elegir_paquete");
  if (!ruta) return false;
  try {
    const revision = await invoke<RevisionLayout>("revisar_layout", { ruta });
    if (!(await mostrarRevision(revision))) return false;
    const id = await invoke<string>("instalar_layout", { ruta });
    await cargarLayouts();
    aplicado = null;
    await usarLayout(id);
    avisar(`${t("Layout instalado")}: ${layoutActual()?.nombre ?? id}`);
    return true;
  } catch (error) {
    await mostrarError(String(error));
    return false;
  }
}

export async function quitarLayout(layout: Layout): Promise<boolean> {
  if (!(await confirmar(t("¿Quitar este layout?"), layout.nombre, t("Quitar")))) return false;
  try {
    await invoke("quitar_layout", { id: layout.id });
  } catch (error) {
    avisar(String(error));
    return false;
  }
  await cargarLayouts();
  if (ajustes().layoutActivo === layout.id) await usarLayout("");
  return true;
}
