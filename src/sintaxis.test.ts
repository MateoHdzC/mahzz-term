import { describe, expect, it } from "vitest";
import { tokenizar, type TipoToken } from "./sintaxis";

function piezas(texto: string): [string, TipoToken][] {
  return tokenizar(texto).map((token) => [texto.slice(token.desde, token.hasta), token.tipo]);
}

describe("tokenizar", () => {
  it("marca el primer nombre como comando verificable", () => {
    expect(tokenizar("git status")).toEqual([{ desde: 0, hasta: 3, tipo: "comando", verificable: true }]);
  });

  it("separa comandos, parámetros y tuberías", () => {
    expect(piezas("Get-ChildItem -Path C:\\ | Select-Object Name")).toEqual([
      ["Get-ChildItem", "comando"],
      ["-Path", "parametro"],
      ["|", "operador"],
      ["Select-Object", "comando"],
    ]);
  });

  it("reconoce variables con ámbito", () => {
    expect(piezas("$env:PATH")).toEqual([["$env:PATH", "variable"]]);
  });

  it("reconoce comentarios de línea y de bloque", () => {
    expect(piezas("# hola")).toEqual([["# hola", "comentario"]]);
    expect(piezas("<# varias\nlíneas #> ls")).toEqual([
      ["<# varias\nlíneas #>", "comentario"],
      ["ls", "comando"],
    ]);
  });

  it("respeta las comillas dobladas dentro de un texto", () => {
    expect(piezas("echo 'a''b'")).toEqual([
      ["echo", "comando"],
      ["'a''b'", "texto"],
    ]);
  });

  it("lleva un texto sin cerrar hasta el final", () => {
    expect(piezas("echo 'abc")).toEqual([
      ["echo", "comando"],
      ["'abc", "texto"],
    ]);
  });

  it("toma un here-string completo como texto", () => {
    expect(piezas("@'\nhola\n'@")).toEqual([["@'\nhola\n'@", "texto"]]);
  });

  it("entiende palabras clave, bloques y números", () => {
    expect(piezas("if ($x -gt 5) { echo hi }")).toEqual([
      ["if", "clave"],
      ["(", "operador"],
      ["$x", "variable"],
      ["-gt", "parametro"],
      ["5", "numero"],
      [")", "operador"],
      ["{", "operador"],
      ["echo", "comando"],
      ["}", "operador"],
    ]);
  });

  it("no marca como verificable un comando dentro de un bloque", () => {
    const dentro = tokenizar("{ echo hi }").find((token) => token.tipo === "comando");
    expect(dentro?.verificable).toBe(false);
  });

  it("reconoce rangos y tamaños como números", () => {
    expect(piezas("1..10")).toEqual([["1..10", "numero"]]);
    expect(piezas("$a = 10MB")).toEqual([
      ["$a", "variable"],
      ["=", "operador"],
      ["10MB", "numero"],
    ]);
  });

  it("toma el nombre de una función como comando", () => {
    expect(piezas("function Hola { }")).toEqual([
      ["function", "clave"],
      ["Hola", "comando"],
      ["{", "operador"],
      ["}", "operador"],
    ]);
  });

  it("devuelve una lista vacía para un texto vacío", () => {
    expect(tokenizar("")).toEqual([]);
  });
});
