import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async (_orden: string, _datos?: unknown): Promise<unknown> => undefined));
const avisar = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("./dialogos", () => ({ avisar }));

const { abrirEnlace, decorarEnlaces } = await import("./enlaces");

function decorar(html: string, soloWeb = false): HTMLElement {
  const raiz = document.createElement("div");
  raiz.innerHTML = html;
  decorarEnlaces(raiz, soloWeb);
  return raiz;
}

function enlaces(html: string, soloWeb = false): (string | null)[] {
  return [...decorar(html, soloWeb).querySelectorAll(".enlace")].map((enlace) => enlace.textContent);
}

describe("decorarEnlaces", () => {
  it("reconoce direcciones web, rutas y commits en la misma línea", () => {
    expect(enlaces("ver https://mahzzterm.dev/docs en src/main.ts:12:5 (3e2647f)")).toEqual([
      "https://mahzzterm.dev/docs",
      "src/main.ts:12:5",
      "3e2647f",
    ]);
  });

  it.each([
    ["C:\\proyecto\\src\\main.ts:8", "C:\\proyecto\\src\\main.ts:8"],
    ["./src/main.ts", "./src/main.ts"],
    ["../otro/a.ts", "../otro/a.ts"],
    ["(https://mahzzterm.dev/a)", "https://mahzzterm.dev/a"],
    ["'https://mahzzterm.dev/a'", "https://mahzzterm.dev/a"],
  ])("en %s marca el enlace completo", (texto, esperado) => {
    expect(enlaces(texto)).toEqual([esperado]);
  });

  it("no confunde con un commit un número ni una palabra de letras hexadecimales", () => {
    expect(enlaces("1234567 defaced abc123")).toEqual([]);
  });

  it("no cambia el texto que se ve", () => {
    const texto = "antes src/a.ts medio https://mahzzterm.dev después";
    expect(decorar(texto).textContent).toBe(texto);
  });

  it("respeta los colores de alrededor y no crea HTML a partir del texto", () => {
    const raiz = decorar('<span style="color:red">src/a.ts &lt;b&gt;</span>');
    expect(raiz.querySelector("span[style] > .enlace")?.textContent).toBe("src/a.ts");
    expect(raiz.querySelector("b")).toBeNull();
  });

  it("en una carpeta remota solo marca las direcciones web", () => {
    expect(enlaces("src/a.ts 3e2647f http://mahzzterm.dev", true)).toEqual(["http://mahzzterm.dev"]);
  });
});

describe("abrirEnlace", () => {
  const verCommit = vi.fn();

  beforeEach(() => {
    invoke.mockClear();
    avisar.mockClear();
    verCommit.mockClear();
  });

  it.each([
    ["src/main.ts:12:5", "C:\\proyecto", "C:\\proyecto\\src\\main.ts"],
    ["./src/main.ts", "C:\\proyecto", "C:\\proyecto\\src\\main.ts"],
    ["D:/otro/a.ts:3", "C:\\proyecto", "D:\\otro\\a.ts"],
    ["src/main.ts", null, "src\\main.ts"],
    ["https://mahzzterm.dev:8443/a/b", "C:\\proyecto", "https://mahzzterm.dev:8443/a/b"],
  ])("abre %s desde %s", async (texto, carpeta, destino) => {
    await abrirEnlace(texto, carpeta, verCommit);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("abrir_externo", { destino });
    expect(verCommit).not.toHaveBeenCalled();
  });

  it("un commit se muestra en la terminal en vez de abrirse afuera", async () => {
    await abrirEnlace("3e2647f", "C:\\proyecto", verCommit);
    expect(verCommit).toHaveBeenCalledExactlyOnceWith("git show 3e2647f");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("si no se puede abrir, avisa en vez de fallar", async () => {
    invoke.mockRejectedValueOnce(new Error("no existe"));
    await expect(abrirEnlace("src/no.ts", "C:\\proyecto", verCommit)).resolves.toBeUndefined();
    expect(avisar).toHaveBeenCalledOnce();
  });
});
