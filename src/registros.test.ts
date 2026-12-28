import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async (_orden: string, _datos?: unknown): Promise<unknown> => undefined));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

const { iniciarRegistro, ocultarSecretos } = await import("./registros");

function clave(prefijo: string, largo: number): string {
  return prefijo + "aB3dE6gH9k".repeat(8).slice(0, largo);
}

describe("ocultarSecretos", () => {
  it.each([
    ["OpenAI", clave("sk-proj-", 30)],
    ["Anthropic", clave("sk-ant-", 30)],
    ["GitHub", clave("ghp_", 36)],
    ["GitHub por permisos", clave("github_pat_", 50)],
    ["GitLab", clave("glpat-", 20)],
    ["Slack", clave("xoxb-", 24)],
    ["Google", clave("AIza", 35)],
    ["AWS", `AKIA${"ABCDEFGH12345678"}`],
    ["JWT", [clave("eyJ", 20), clave("", 20), clave("", 20)].join(".")],
  ])("oculta una clave de %s suelta en la salida", (_servicio, secreto) => {
    expect(ocultarSecretos(`antes ${secreto} después`)).toBe("antes [oculto] después");
  });

  it("oculta una clave privada completa, con todas sus líneas", () => {
    const tipo = "RSA PRIVATE KEY";
    const texto = [`-----BEGIN ${tipo}-----`, clave("", 60), clave("", 40), `-----END ${tipo}-----`, "listo"].join("\n");
    expect(ocultarSecretos(texto)).toBe("[oculto]\nlisto");
  });

  it("oculta todas las apariciones, no solo la primera", () => {
    const secreto = clave("ghp_", 36);
    expect(ocultarSecretos(`${secreto}\n${secreto}`)).toBe("[oculto]\n[oculto]");
  });

  it("en una cabecera deja el tipo de autorización y oculta el valor", () => {
    expect(ocultarSecretos(`Authorization: Bearer ${clave("", 40)}`)).toBe("Authorization: Bearer [oculto]");
  });

  it.each([
    ["DB_PASSWORD=hunter2", "DB_PASSWORD=[oculto]"],
    ['{"api_key": "abcdef123", "id": 7}', '{"api_key": "[oculto]", "id": 7}'],
    ["client_secret: 'abcdef123'", "client_secret: '[oculto]'"],
    ["Token = abcdef123; otro=1", "Token = [oculto]; otro=1"],
  ])("en %s conserva el nombre y oculta el valor", (texto, esperado) => {
    expect(ocultarSecretos(texto)).toBe(esperado);
  });

  it.each(["npm run build\n12 archivos en 3 s", "commit 3e2647fa891f254eed5dcab8dde36c1df3236ec4", "sk-corta", "token: ok"])(
    "no toca un texto sin secretos: %s",
    (texto) => {
      expect(ocultarSecretos(texto)).toBe(texto);
    },
  );
});

describe("iniciarRegistro", () => {
  const registro = {
    comando: "npm test",
    carpeta: "C:\\proyecto",
    codigo: 0,
    duracion: 10,
    inicio: new Date(2026, 0, 5, 23, 59).getTime(),
    texto: "ok",
    host: null,
  };

  function terminar(cambios: object): void {
    window.dispatchEvent(new CustomEvent("mahzz:bloque-terminado", { detail: { ...registro, ...cambios } }));
  }

  let escuchar: { mockRestore(): void };
  let oyentes: [string, EventListener][];

  beforeEach(() => {
    invoke.mockClear();
    oyentes = [];
    const original = window.addEventListener.bind(window);
    escuchar = vi.spyOn(window, "addEventListener").mockImplementation((tipo: string, oyente: unknown) => {
      oyentes.push([tipo, oyente as EventListener]);
      original(tipo, oyente as EventListener);
    });
    iniciarRegistro();
  });

  afterEach(() => {
    escuchar.mockRestore();
    for (const [tipo, oyente] of oyentes) window.removeEventListener(tipo, oyente);
  });

  it("guarda el bloque en el día local en que empezó, con dos cifras", () => {
    terminar({});
    expect(invoke).toHaveBeenCalledExactlyOnceWith("guardar_registro", {
      entrada: { ...registro, fragmento: undefined },
      dia: "2026-01-05",
    });
  });

  it("limpia los secretos de la salida y del fragmento antes de guardar", () => {
    terminar({ texto: "API_TOKEN=abcdef123", fragmento: "password: hunter2" });
    expect(invoke.mock.calls[0][1]).toMatchObject({
      entrada: { texto: "API_TOKEN=[oculto]", fragmento: "password: [oculto]" },
    });
  });

  it("no guarda los comandos vacíos ni los que llevan un secreto", () => {
    terminar({ comando: "   " });
    terminar({ comando: "export TOKEN=abc123" });
    expect(invoke).not.toHaveBeenCalled();
  });
});
