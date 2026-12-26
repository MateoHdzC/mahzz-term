import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));

type Historial = typeof import("./historial");
let historial: Historial;

beforeEach(async () => {
  vi.resetModules();
  historial = await import("./historial");
});

function entrada(comando: string, carpeta: string | null = "C:\\proyecto", codigo = 0) {
  return { comando, carpeta, fecha: Date.now(), codigo };
}

describe("pareceSecreto", () => {
  it.each([
    "export TOKEN=abc123",
    "curl -H 'Authorization: Bearer xyz'",
    "git clone https://ghp_abcdefghijklmnop@github.com/x/y",
    "set password=hunter2",
    "aws configure set aws_access_key_id AKIAABCDEFGHIJKL",
    "$env:OPENAI_API_KEY = 'sk-proj-12345678'",
  ])("detecta un secreto en %s", (comando) => {
    expect(historial.pareceSecreto(comando)).toBe(true);
  });

  it.each(["git status", "npm run build", "cd tokens", "echo hola"])("deja pasar %s", (comando) => {
    expect(historial.pareceSecreto(comando)).toBe(false);
  });
});

describe("historial", () => {
  it("no guarda los comandos con secretos y avisa", () => {
    const aviso = vi.fn();
    window.addEventListener("mahzz:secreto", aviso);
    historial.registrarEnHistorial(entrada("export TOKEN=abc"));
    window.removeEventListener("mahzz:secreto", aviso);
    expect(aviso).toHaveBeenCalledOnce();
    expect(historial.entradasHistorial()).toEqual([]);
  });

  it("recorre los comandos sin repetidos, quedándose con el más reciente", () => {
    for (const comando of ["ls", "git status", "ls", "npm test"]) historial.registrarEnHistorial(entrada(comando));
    expect(historial.comandosRecorribles()).toEqual(["git status", "ls", "npm test"]);
  });

  it("sugiere el resto del comando, prefiriendo la misma carpeta y los que salieron bien", () => {
    historial.registrarEnHistorial(entrada("git push origin main", "C:\\otra", 0));
    historial.registrarEnHistorial(entrada("git pull", "C:\\proyecto", 1));
    historial.registrarEnHistorial(entrada("git push --force", "C:\\proyecto", 0));
    historial.registrarEnHistorial(entrada("git log", "C:\\otra", 1));
    expect(historial.sugerenciaFantasma("git p", "C:\\proyecto")).toBe("ush --force");
    expect(historial.sugerenciaFantasma("git push", "C:\\proyecto")).toBe(" --force");
    expect(historial.sugerenciaFantasma("docker", "C:\\proyecto")).toBeNull();
  });

  it("no sugiere comandos de varias líneas", () => {
    historial.registrarEnHistorial(entrada("if ($x) {\n  ls\n}"));
    expect(historial.sugerenciaFantasma("if", "C:\\proyecto")).toBeNull();
  });

  it("lista las carpetas recientes sin repetir y con límite", () => {
    for (const carpeta of ["C:\\a", "C:\\b", "C:\\a", "C:\\c"]) historial.registrarEnHistorial(entrada("ls", carpeta));
    expect(historial.carpetasRecientes(2)).toEqual(["C:\\c", "C:\\a"]);
  });
});
