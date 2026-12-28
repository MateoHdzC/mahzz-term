import { EditorView } from "@codemirror/view";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Archivo {
  texto: string;
  fecha: number;
  crlf?: boolean;
  bom?: boolean;
  binario?: boolean;
  grande?: boolean;
}

const invoke = vi.hoisted(() => vi.fn<(orden: string, datos: Record<string, unknown>) => Promise<unknown>>());
const limpiar = vi.hoisted(() => vi.fn((html: string, _opciones: unknown) => html.replaceAll("peligro", "limpio")));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("dompurify", () => ({ default: { sanitize: limpiar } }));

const { PanelVisor } = await import("./visor");
await Promise.all([import("marked"), import("dompurify")]);

vi.setConfig({ testTimeout: 20_000 });

function esperar<T>(condicion: () => T): Promise<T> {
  return vi.waitFor(condicion, { timeout: 8000 });
}

let disco: Map<string, Archivo>;
let elemento: HTMLElement;
let visor: InstanceType<typeof PanelVisor>;
const alCerrar = vi.fn();
const duenio = {};

function llamadas(orden: string): Record<string, unknown>[] {
  return invoke.mock.calls.filter(([nombre]) => nombre === orden).map(([, datos]) => datos);
}

function pestanas(): string[] {
  return [...elemento.querySelectorAll<HTMLElement>(".visor__pestana")].map((pestana) => pestana.title);
}

function contenido(): HTMLElement {
  return elemento.querySelector<HTMLElement>(".visor__contenido:not([hidden])")!;
}

function editor(): EditorView {
  return EditorView.findFromDOM(contenido())!;
}

function escribir(texto: string): void {
  const vista = editor();
  vista.dispatch({ changes: { from: 0, to: vista.state.doc.length, insert: texto } });
}

function cerrarPestana(ruta: string): void {
  const pestana = [...elemento.querySelectorAll<HTMLElement>(".visor__pestana")].find((actual) => actual.title === ruta);
  pestana!.querySelector<HTMLElement>(".visor__pestana-cerrar")!.click();
}

async function responder(selector: string): Promise<void> {
  const boton = await esperar(() => {
    const encontrado = document.querySelector<HTMLElement>(`dialog ${selector}`);
    if (!encontrado) throw new Error("Todavía no se abrió el diálogo");
    return encontrado;
  });
  boton.click();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval"] });
  disco = new Map([
    ["C:\\p\\a.txt", { texto: "uno", fecha: 1 }],
    ["C:\\p\\b.txt", { texto: "dos", fecha: 1 }],
    ["C:\\p2\\c.txt", { texto: "tres", fecha: 1 }],
  ]);
  invoke.mockReset().mockImplementation(async (orden, datos) => {
    const archivo = disco.get(datos.ruta as string);
    if (orden === "leer_texto") {
      if (!archivo) throw new Error("no existe");
      return { ...archivo, tamano: archivo.texto.length };
    }
    if (orden === "fecha_archivo") return archivo?.fecha ?? 0;
    if (orden === "leer_binario") return new TextEncoder().encode(archivo!.texto).buffer;
    if (orden === "guardar_texto") {
      if (archivo && archivo.fecha !== datos.fecha && !datos.forzar) throw new Error("CAMBIADO_AFUERA");
      const fecha = (archivo?.fecha ?? 0) + 1;
      disco.set(datos.ruta as string, { ...archivo, texto: datos.texto as string, fecha });
      return fecha;
    }
    return null;
  });
  limpiar.mockClear();
  alCerrar.mockClear();
  elemento = document.createElement("section");
  document.body.replaceChildren(elemento);
  visor = new PanelVisor(elemento, { alCerrar });
  visor.cambiarDuenio(duenio);
});

afterEach(() => {
  visor.soltarDe(duenio);
  vi.useRealTimers();
});

describe("contenido que no es de confianza", () => {
  it("un Markdown pasa por el limpiador antes de mostrarse", async () => {
    disco.set("C:\\p\\leer.md", { texto: "# Hola\n\n<i>peligro</i>", fecha: 1 });
    await visor.abrir("C:\\p\\leer.md");
    await esperar(() => expect(contenido().querySelector("article h1")?.textContent).toBe("Hola"));
    expect(contenido().querySelector("i")?.textContent).toBe("limpio");
    expect(limpiar).toHaveBeenCalledWith(expect.any(String), { USE_PROFILES: { html: true } });
  });

  it("los enlaces de un Markdown nunca navegan la app, y solo los web se abren afuera", async () => {
    disco.set("C:\\p\\leer.md", { texto: "[web](https://mahzzterm.dev) [local](file:///C:/x.exe) [rel](otro.md)", fecha: 1 });
    await visor.abrir("C:\\p\\leer.md");
    await esperar(() => expect(contenido().querySelectorAll("a")).toHaveLength(3));
    for (const enlace of contenido().querySelectorAll("a")) {
      const clic = new MouseEvent("click", { bubbles: true, cancelable: true });
      enlace.dispatchEvent(clic);
      expect(clic.defaultPrevented).toBe(true);
    }
    expect(llamadas("abrir_externo")).toEqual([{ destino: "https://mahzzterm.dev" }]);
  });

  it("las celdas de una planilla también se limpian", async () => {
    disco.set("C:\\p\\datos.csv", { texto: "nombre,nota\npeligro,2", fecha: 1 });
    await visor.abrir("C:\\p\\datos.csv");
    expect(contenido().textContent).toContain("limpio");
    expect(contenido().textContent).not.toContain("peligro");
  });
});

describe("planillas", () => {
  it("numera las filas y nombra las columnas como Excel, también después de la Z", async () => {
    const fila = Array.from({ length: 28 }, (_, indice) => `v${indice}`).join(",");
    disco.set("C:\\p\\ancha.csv", { texto: `${fila}\n${fila}`, fecha: 1 });
    await visor.abrir("C:\\p\\ancha.csv");
    const cabecera = [...contenido().querySelectorAll("thead th")].map((celda) => celda.textContent);
    expect(cabecera).toHaveLength(29);
    expect([cabecera[1], cabecera[26], cabecera[27], cabecera[28]]).toEqual(["A", "Z", "AA", "AB"]);
    expect([...contenido().querySelectorAll(".visor__fila-numero")].map((celda) => celda.textContent)).toEqual(["1", "2"]);
  });
});

describe("abrir archivos", () => {
  it("no abre dos veces el mismo archivo aunque cambien las mayúsculas", async () => {
    await visor.abrir("C:\\p\\a.txt");
    await visor.abrir("C:\\p\\b.txt");
    await visor.abrir("c:\\P\\A.TXT");
    expect(pestanas()).toEqual(["C:\\p\\a.txt", "C:\\p\\b.txt"]);
    expect(editor().state.doc.toString()).toBe("uno");
  });

  it.each([{ binario: true }, { grande: true }])("con un archivo %o muestra una nota en vez del editor", async (marca) => {
    disco.set("C:\\p\\raro.dat", { texto: "", fecha: 1, ...marca });
    await visor.abrir("C:\\p\\raro.dat");
    expect(contenido().querySelector(".visor__nota")).not.toBeNull();
    expect(contenido().querySelector(".cm-editor")).toBeNull();
  });

  it("si no se puede leer, muestra el error en su pestaña", async () => {
    await visor.abrir("C:\\p\\borrado.txt");
    expect(contenido().querySelector(".visor__nota")?.textContent).toContain("no existe");
  });
});

describe("guardar", () => {
  it("marca los cambios sin guardar, y los desmarca si volvés al texto original", async () => {
    await visor.abrir("C:\\p\\a.txt");
    expect(visor.hayCambiosSinGuardar()).toBe(false);
    escribir("otro");
    expect(visor.hayCambiosSinGuardar()).toBe(true);
    escribir("uno");
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("conserva el formato del archivo original", async () => {
    disco.set("C:\\p\\win.txt", { texto: "a\nb", fecha: 7, crlf: true, bom: true });
    await visor.abrir("C:\\p\\win.txt");
    escribir("a\nc");
    expect(await visor.guardar()).toBe(true);
    expect(llamadas("guardar_texto")).toEqual([
      { ruta: "C:\\p\\win.txt", texto: "a\nc", crlf: true, bom: true, fecha: 7, forzar: false },
    ]);
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("no escribe el disco si no hay cambios", async () => {
    await visor.abrir("C:\\p\\a.txt");
    expect(await visor.guardar()).toBe(true);
    expect(llamadas("guardar_texto")).toEqual([]);
  });

  it("si otro lo modificó y cancelás, no pisa el archivo ni pierde lo tuyo", async () => {
    await visor.abrir("C:\\p\\a.txt");
    escribir("lo mío");
    disco.set("C:\\p\\a.txt", { texto: "lo del agente", fecha: 9 });
    const guardado = visor.guardar();
    await responder(".boton:not(.boton--principal):not(.boton--peligro)");
    expect(await guardado).toBe(false);
    expect(disco.get("C:\\p\\a.txt")?.texto).toBe("lo del agente");
    expect(editor().state.doc.toString()).toBe("lo mío");
    expect(visor.hayCambiosSinGuardar()).toBe(true);
  });

  it("si otro lo modificó y elegís reemplazar, queda tu versión", async () => {
    await visor.abrir("C:\\p\\a.txt");
    escribir("lo mío");
    disco.set("C:\\p\\a.txt", { texto: "lo del agente", fecha: 9 });
    const guardado = visor.guardar();
    await responder(".boton--peligro");
    expect(await guardado).toBe(true);
    expect(disco.get("C:\\p\\a.txt")?.texto).toBe("lo mío");
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("si el disco falla, el archivo sigue marcado como sin guardar", async () => {
    await visor.abrir("C:\\p\\a.txt");
    escribir("nuevo");
    invoke.mockRejectedValueOnce(new Error("disco lleno"));
    expect(await visor.guardar()).toBe(false);
    expect(visor.hayCambiosSinGuardar()).toBe(true);
  });
});

describe("cambios hechos afuera", () => {
  it("recarga solo el archivo si no lo estabas editando", async () => {
    await visor.abrir("C:\\p\\a.txt");
    disco.set("C:\\p\\a.txt", { texto: "nuevo", fecha: 2 });
    window.dispatchEvent(new Event("focus"));
    await esperar(() => expect(editor().state.doc.toString()).toBe("nuevo"));
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("si lo estabas editando, avisa y no toca tu texto", async () => {
    await visor.abrir("C:\\p\\a.txt");
    escribir("lo mío");
    disco.set("C:\\p\\a.txt", { texto: "nuevo", fecha: 2 });
    window.dispatchEvent(new Event("focus"));
    await esperar(() => expect(elemento.querySelector(".visor__aviso--afuera")).not.toBeNull());
    expect(editor().state.doc.toString()).toBe("lo mío");
  });
});

describe("cerrar", () => {
  beforeEach(async () => {
    await visor.abrir("C:\\p\\a.txt");
    escribir("cambiado");
  });

  it("cancelar deja el archivo abierto con sus cambios", async () => {
    const resuelto = visor.resolverSinGuardar(duenio);
    await responder(".boton:not(.boton--principal):not(.boton--peligro)");
    expect(await resuelto).toBe(false);
    expect(pestanas()).toEqual(["C:\\p\\a.txt"]);
    expect(visor.hayCambiosSinGuardar()).toBe(true);
  });

  it("descartar cierra sin escribir el disco", async () => {
    cerrarPestana("C:\\p\\a.txt");
    await responder(".boton--peligro");
    await esperar(() => expect(pestanas()).toEqual([]));
    expect(disco.get("C:\\p\\a.txt")?.texto).toBe("uno");
    expect(alCerrar).toHaveBeenCalledOnce();
  });

  it("guardar escribe el disco y recién después cierra", async () => {
    cerrarPestana("C:\\p\\a.txt");
    await responder(".boton--principal");
    await esperar(() => expect(pestanas()).toEqual([]));
    expect(disco.get("C:\\p\\a.txt")?.texto).toBe("cambiado");
  });

  it("al cerrar el activo pasa al vecino", async () => {
    await visor.abrir("C:\\p\\b.txt");
    cerrarPestana("C:\\p\\b.txt");
    await esperar(() => expect(pestanas()).toEqual(["C:\\p\\a.txt"]));
    expect(editor().state.doc.toString()).toBe("cambiado");
    expect(visor.visible).toBe(true);
  });
});

describe("archivos movidos o borrados", () => {
  beforeEach(async () => {
    for (const ruta of ["C:\\p\\a.txt", "C:\\p\\b.txt", "C:\\p2\\c.txt"]) await visor.abrir(ruta);
  });

  it("al renombrar una carpeta actualiza lo de adentro y no otra que empieza igual", () => {
    visor.alMoverRuta("c:\\P", "C:\\nueva");
    expect(pestanas()).toEqual(["C:\\nueva\\a.txt", "C:\\nueva\\b.txt", "C:\\p2\\c.txt"]);
  });

  it("al renombrar un archivo cambia también el nombre de la pestaña", () => {
    visor.alMoverRuta("C:\\p\\a.txt", "C:\\p\\z.txt");
    expect(pestanas()[0]).toBe("C:\\p\\z.txt");
    expect(elemento.querySelector(".visor__pestana-nombre")?.textContent).toBe("z.txt");
  });

  it("al borrar una carpeta cierra sus archivos, salvo los que tienen cambios sin guardar", async () => {
    await visor.abrir("C:\\p\\b.txt");
    escribir("sin guardar");
    visor.alBorrarRuta("C:\\p");
    await esperar(() => expect(pestanas()).toEqual(["C:\\p\\b.txt", "C:\\p2\\c.txt"]));
    expect(visor.hayCambiosSinGuardar()).toBe(true);
    expect(document.querySelector("dialog")).toBeNull();
  });
});

describe("archivos por pestaña de la terminal", () => {
  it("cada pestaña tiene los suyos y los recupera al volver", async () => {
    const otro = {};
    await visor.abrir("C:\\p\\a.txt");
    visor.cambiarDuenio(otro);
    expect(pestanas()).toEqual([]);
    expect(visor.visible).toBe(false);
    visor.cambiarDuenio(duenio);
    expect(pestanas()).toEqual(["C:\\p\\a.txt"]);
    expect(visor.visible).toBe(true);
  });

  it("lo que se exporta se puede restaurar igual", async () => {
    await visor.abrir("C:\\p\\a.txt");
    await visor.abrir("C:\\p\\b.txt");
    await visor.abrir("C:\\p\\a.txt");
    const exportado = visor.exportarDe(duenio)!;
    expect(exportado).toEqual({ rutas: ["C:\\p\\a.txt", "C:\\p\\b.txt"], activa: 0, visible: true });
    const otro = {};
    await visor.restaurar(otro, exportado);
    expect(visor.exportarDe(otro)).toEqual(exportado);
    visor.soltarDe(otro);
    expect(visor.exportarDe(otro)).toBeUndefined();
  });
});
