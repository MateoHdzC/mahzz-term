import { afterEach, describe, expect, it } from "vitest";
import { accionDeTecla, combinacionActual, combinacionDeEvento, definirAtajos, textoAtajo } from "./atajos";

function tecla(key: string, modificadores: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", { key, ...modificadores });
}

describe("atajos", () => {
  afterEach(() => definirAtajos({}));

  it("reconoce los atajos predeterminados", () => {
    expect(accionDeTecla(tecla("T", { ctrlKey: true, shiftKey: true }))).toBe("nuevaPestana");
    expect(accionDeTecla(tecla("f", { ctrlKey: true }))).toBe("buscar");
    expect(accionDeTecla(tecla("F", { ctrlKey: true, shiftKey: true }))).toBe("buscarLogs");
    expect(accionDeTecla(tecla("3", { ctrlKey: true }))).toBe("irPestana3");
  });

  it("exige los modificadores exactos", () => {
    expect(accionDeTecla(tecla("f"))).toBeNull();
    expect(accionDeTecla(tecla("f", { ctrlKey: true, altKey: true }))).toBeNull();
  });

  it("arma la combinación de un evento e ignora los modificadores sueltos", () => {
    expect(combinacionDeEvento(tecla("T", { ctrlKey: true, shiftKey: true }))).toBe("ctrl+shift+t");
    expect(combinacionDeEvento(tecla("Shift", { shiftKey: true }))).toBeNull();
    expect(combinacionDeEvento(tecla("Control", { ctrlKey: true }))).toBeNull();
  });

  it("un atajo propio reemplaza al predeterminado de esa acción", () => {
    definirAtajos({ buscar: "ctrl+k" });
    expect(accionDeTecla(tecla("k", { ctrlKey: true }))).toBe("buscar");
    expect(accionDeTecla(tecla("f", { ctrlKey: true }))).toBeNull();
    expect(combinacionActual("buscar")).toBe("ctrl+k");
    expect(textoAtajo("buscar")).toBe("Ctrl+K");
  });

  it("muestra las teclas especiales con nombre legible", () => {
    expect(textoAtajo("pestanaSiguiente")).toBe("Ctrl+Tab");
    expect(textoAtajo("panelArriba")).toBe("Ctrl+Alt+↑");
  });
});
