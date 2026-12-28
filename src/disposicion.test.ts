import { describe, expect, it } from "vitest";
import { dividirPanel, listarPaneles, quitarPanel, type Nodo } from "./disposicion";
import type { Panel } from "./panel";

function panelFalso(nombre: string): Panel {
  return { nombre } as unknown as Panel;
}

describe("disposición de paneles", () => {
  const a = panelFalso("a");
  const b = panelFalso("b");
  const c = panelFalso("c");

  it("divide un panel suelto a la mitad", () => {
    const raiz = dividirPanel({ tipo: "panel", panel: a }, a, b, "fila");
    expect(raiz).toMatchObject({ tipo: "division", direccion: "fila", proporcion: 0.5 });
    expect(listarPaneles(raiz)).toEqual([a, b]);
  });

  it("divide solo el panel pedido dentro de un árbol", () => {
    let raiz: Nodo = dividirPanel({ tipo: "panel", panel: a }, a, b, "fila");
    raiz = dividirPanel(raiz, b, c, "columna");
    expect(listarPaneles(raiz)).toEqual([a, b, c]);
    expect(raiz.tipo === "division" && raiz.b).toMatchObject({ tipo: "division", direccion: "columna" });
  });

  it("no cambia nada si el panel no está en el árbol", () => {
    const hoja: Nodo = { tipo: "panel", panel: a };
    expect(dividirPanel(hoja, b, c, "fila")).toBe(hoja);
  });

  it("al quitar un panel, su hermano ocupa el lugar de la división", () => {
    let raiz: Nodo = dividirPanel({ tipo: "panel", panel: a }, a, b, "fila");
    raiz = dividirPanel(raiz, b, c, "columna");
    const resultado = quitarPanel(raiz, b);
    expect(resultado && listarPaneles(resultado)).toEqual([a, c]);
    expect(resultado?.tipo === "division" && resultado.b).toEqual({ tipo: "panel", panel: c });
  });

  it("al quitar el último panel queda vacío", () => {
    expect(quitarPanel({ tipo: "panel", panel: a }, a)).toBeNull();
  });
});
