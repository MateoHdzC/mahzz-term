import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn<(orden: string, datos?: Record<string, unknown>) => Promise<unknown>>());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const { esRiesgoso } = await import("./mahzz-pedidos");
const { iniciarRegistro, ocultarSecretos } = await import("./registros");
const { PanelVisor } = await import("./visor");
await Promise.all([import("marked"), import("dompurify")]);

vi.setConfig({ testTimeout: 20_000 });

function esperar<T>(condicion: () => T): Promise<T> {
  return vi.waitFor(condicion, { timeout: 8000 });
}

describe("comandos que borran", () => {
  it.each([
    "rm -fr x",
    "rm -vfr x",
    "rm --recursive x",
    "rm --force x",
    "rm x -f",
    "ls -Recurse | Remove-Item",
    "ls *.log | ForEach-Object { Remove-Item $_ }",
    "find . -name '*.log' | xargs -0 rm",
    "find . -name '*.log' -delete",
    "find . -exec rm {} +",
    "git push origin :rama",
    "git push origin ':rama'",
    "git -C otra push origin :rama",
    "git push --mirror",
    "git push -d origin rama",
    "git push -uf origin main",
    "git branch --delete --force x",
    "git branch -df x",
    "git branch x -D",
    "docker compose down --volumes",
    "docker compose -f otro.yml down -v",
    "docker-compose down -v",
  ])("avisa con %s", (comando) => {
    expect(esRiesgoso(comando)).toBe(true);
  });

  it.each([
    "rm nota.txt -Confirm",
    "rm nota.txt -Verbose",
    "rm nota.txt",
    "Remove-Item nota.txt -WhatIf",
    "npm run rm-dist -- --force",
    "docker build --rm -f Dockerfile .",
    "test -f nota.txt || rm nota.txt",
    "cat nota.txt | grep rm",
    "find . -name x",
    "find . -name '*.ts'",
    "git push origin main:main",
    "git push && docker compose up -d",
    "git push -o ci.skip",
    "git branch --delete unida",
    "git branch -r",
    "git branch --sort -committerDate",
    "docker compose up -d",
  ])("no molesta con %s", (comando) => {
    expect(esRiesgoso(comando)).toBe(false);
  });
});

describe("secretos en los logs", () => {
  it.each([
    ['password="mi clave secreta" fin', 'password="[oculto]" fin'],
    ['password: "correcta caballo"', 'password: "[oculto]"'],
    ["$clave_password = 'uno ''dos'' tres'", "$clave_password = '[oculto]'"],
    ['{"secret": "a \\"b\\" cdef", "id": "un dato"}', '{"secret": "[oculto]", "id": "un dato"}'],
    ["postgres://usuario:clave@host/db", "postgres://usuario:[oculto]@host/db"],
    ["redis://:cl@ve@host:6379", "redis://:[oculto]@host:6379"],
    ["authorization: bearer abcdefghijklmnopqrstuvwxyz", "authorization: bearer [oculto]"],
    ["Authorization: Basic dXNlcjpwYXNz", "Authorization: Basic [oculto]"],
    ["basic dXNlcjpwYXNzd29yZDEyMw==", "basic [oculto]"],
    ["BEARER aB3dE6gH9kaB3dE6gH9k", "BEARER [oculto]"],
    ["https://u:c@host:8443/a?b=c#d", "https://u:[oculto]@host:8443/a?b=c#d"],
    ['"Authorization": "token abc123"', '"Authorization": "token [oculto]"'],
  ])("en %s oculta el valor completo", (texto, esperado) => {
    expect(ocultarSecretos(texto)).toBe(esperado);
    expect(ocultarSecretos(esperado)).toBe(esperado);
  });

  it.each([
    "http://localhost:1420/@vite/client",
    "https://registry.npmjs.org/@tauri-apps/api",
    "git@github.com:MateoHdzC/mahzz-term.git",
    "basic internationalization",
    "Bearer authentication-required",
    "http://host:8080?correo=a@b.com",
    '"http://host:1","a@b.com"',
    'password=""',
  ])("no toca %s", (texto) => {
    expect(ocultarSecretos(texto)).toBe(texto);
  });

  it("no se vuelve lento con una salida larga", () => {
    const salidas = ["aB3dE6gH9k".repeat(20_000), "http://host:8080/a/b ".repeat(10_000), `token: "${"\\a".repeat(100_000)}`];
    const inicio = performance.now();
    for (const salida of salidas) ocultarSecretos(salida);
    expect(performance.now() - inicio).toBeLessThan(2000);
  });

  it("también limpia el comando que se guarda", () => {
    invoke.mockReset().mockResolvedValue(undefined);
    iniciarRegistro();
    const detail = { comando: "psql postgres://u:clave@host/db", carpeta: null, codigo: 0, duracion: 1, inicio: 0, texto: "", host: null };
    window.dispatchEvent(new CustomEvent("mahzz:bloque-terminado", { detail }));
    expect(invoke.mock.calls[0][1]).toMatchObject({ entrada: { comando: "psql postgres://u:[oculto]@host/db" } });
  });
});

describe("escribir mientras el visor guarda", () => {
  const duenio = {};
  let terminar: ((fecha: number) => void)[];
  let elemento: HTMLElement;
  let visor: InstanceType<typeof PanelVisor>;
  let editor: EditorView;

  function agregar(texto: string): void {
    editor.dispatch({ changes: { from: editor.state.doc.length, insert: texto } });
  }

  function enviados(): unknown[] {
    return invoke.mock.calls.filter(([orden]) => orden === "guardar_texto").map(([, datos]) => datos!.texto);
  }

  async function responder(selector: string): Promise<void> {
    await esperar(() => expect(document.querySelector(`dialog ${selector}`)).not.toBeNull());
    document.querySelector<HTMLElement>(`dialog ${selector}`)!.click();
  }

  beforeEach(async () => {
    terminar = [];
    invoke.mockReset().mockImplementation(async (orden) => {
      if (orden === "leer_texto") return { texto: "uno", fecha: 1, tamano: 3 };
      if (orden === "guardar_texto") return new Promise<number>((resolver) => terminar.push(resolver));
      return 1;
    });
    elemento = document.createElement("section");
    document.body.replaceChildren(elemento);
    visor = new PanelVisor(elemento, { alCerrar: () => undefined });
    visor.cambiarDuenio(duenio);
    await visor.abrir("C:\\p\\a.txt");
    editor = EditorView.findFromDOM(elemento.querySelector<HTMLElement>(".visor__contenido")!)!;
    agregar(" dos");
  });

  it("lo nuevo queda marcado como sin guardar y se puede guardar después", async () => {
    const primero = visor.guardar();
    agregar(" tres");
    terminar[0](2);
    expect(await primero).toBe(true);
    expect(visor.hayCambiosSinGuardar()).toBe(true);
    expect(elemento.querySelector(".visor__pestana--sucia")).not.toBeNull();

    const segundo = visor.guardar();
    terminar[1](3);
    await segundo;
    expect(enviados()).toEqual(["uno dos", "uno dos tres"]);
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("si no escribiste nada más, queda guardado", async () => {
    const guardado = visor.guardar();
    terminar[0](2);
    await guardado;
    expect(visor.hayCambiosSinGuardar()).toBe(false);
  });

  it("la vista no se dibuja encima del editor si pasás a editar mientras se arma", async () => {
    invoke.mockImplementation(async (orden) => {
      if (orden === "leer_texto") return { texto: "# Hola", fecha: 1, tamano: 6 };
      return 1;
    });
    await visor.abrir("C:\\p\\leer.md");
    const contenido = elemento.querySelector<HTMLElement>(".visor__contenido:not([hidden])")!;
    const modo = elemento.querySelector<HTMLElement>(".visor__accion")!;
    await esperar(() => expect(contenido.querySelector("article")).not.toBeNull());
    modo.click();
    await esperar(() => expect(contenido.querySelector(".cm-editor")).not.toBeNull());
    modo.click();
    modo.click();
    await new Promise((resolver) => setTimeout(resolver, 50));
    expect(contenido.querySelector("article")).toBeNull();
    expect(contenido.querySelector(".cm-editor")).not.toBeNull();
  });

  it.each([
    ["la pestaña del archivo", () => elemento.querySelector<HTMLElement>(".visor__pestana-cerrar")!.click()],
    ["la pestaña de la terminal", () => void visor.resolverSinGuardar(duenio)],
  ])("al cerrar %s vuelve a preguntar en vez de perder lo nuevo", async (_caso, cerrar) => {
    cerrar();
    await responder(".boton--principal");
    await esperar(() => expect(terminar).toHaveLength(1));
    agregar(" tres");
    terminar[0](2);
    await responder(".boton:not(.boton--principal):not(.boton--peligro)");
    expect(elemento.querySelectorAll(".visor__pestana")).toHaveLength(1);
    expect(editor.state.doc.toString()).toBe("uno dos tres");
    expect(visor.hayCambiosSinGuardar()).toBe(true);
  });
});
