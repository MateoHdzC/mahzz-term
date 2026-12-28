import { beforeEach, describe, expect, it, vi } from "vitest";

async function cargarEn(idioma: "es" | "en") {
  localStorage.setItem("mahzz-idioma", idioma);
  vi.resetModules();
  return import("./i18n");
}

describe("traducciones", () => {
  beforeEach(() => localStorage.clear());

  it("en español devuelve el texto original", async () => {
    const { t, idiomaWeb } = await cargarEn("es");
    expect(t("Pestañas")).toBe("Pestañas");
    expect(idiomaWeb()).toBe("es");
  });

  it("en inglés traduce los textos conocidos y deja igual los desconocidos", async () => {
    const { t, idiomaWeb } = await cargarEn("en");
    expect(t("Pestañas")).toBe("Tabs");
    expect(t("Texto que no existe")).toBe("Texto que no existe");
    expect(idiomaWeb()).toBe("en");
  });

  it("reemplaza los valores y deja las marcas que no tienen valor", async () => {
    const { t } = await cargarEn("es");
    expect(t("Hola {0}, tenés {1} pestañas", "Mateo", 3)).toBe("Hola Mateo, tenés 3 pestañas");
    expect(t("Falta {0} y {1}", "uno")).toBe("Falta uno y {1}");
  });

  it("guarda el idioma elegido", async () => {
    const { guardarIdioma } = await cargarEn("es");
    guardarIdioma("en");
    expect(localStorage.getItem("mahzz-idioma")).toBe("en");
  });
});
