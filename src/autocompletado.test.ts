import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));

const { analizarLinea } = await import("./autocompletado");

function analizar(texto: string) {
  return analizarLinea(texto, texto.length);
}

describe("analizarLinea", () => {
  it("separa los argumentos ya escritos de la palabra a medio escribir", () => {
    expect(analizar("git che")).toEqual({ argumentos: ["git"], parcial: "che", desde: 4 });
  });

  it("con un espacio al final, la palabra parcial está vacía", () => {
    expect(analizar("npm run ")).toEqual({ argumentos: ["npm", "run"], parcial: "", desde: 8 });
  });

  it("toma un texto entre comillas como una sola palabra", () => {
    expect(analizar("git commit -m 'hola mun")).toEqual({
      argumentos: ["git", "commit", "-m"],
      parcial: "hola mun",
      desde: 14,
    });
  });

  it("después de una tubería o un && empieza un comando nuevo", () => {
    expect(analizar("ls | gre")).toEqual({ argumentos: [], parcial: "gre", desde: 5 });
    expect(analizar("cd x && git st")).toEqual({ argumentos: ["git"], parcial: "st", desde: 12 });
  });

  it("solo mira lo que está antes del cursor", () => {
    expect(analizarLinea("git checkout main", 6)).toEqual({ argumentos: ["git"], parcial: "ch", desde: 4 });
  });
});
