import { Terminal } from "@xterm/xterm";
import { describe, expect, it } from "vitest";
import { capturarRango, type Captura } from "./ansi";

async function capturar(salida: string, columnas = 40, desde = 0, hasta = 10): Promise<Captura> {
  const terminal = new Terminal({ cols: columnas, rows: 10, allowProposedApi: true });
  await new Promise<void>((resolver) => terminal.write(salida, resolver));
  const captura = capturarRango(terminal, desde, hasta);
  terminal.dispose();
  return captura;
}

async function html(salida: string): Promise<string> {
  return (await capturar(salida)).lineasHtml.join("\n");
}

describe("capturarRango", () => {
  it("escapa el HTML que imprime un programa, pero deja el texto igual", async () => {
    const { lineasHtml, texto } = await capturar(`<img src=x onerror="alert('1')"> & más`);
    expect(texto).toBe(`<img src=x onerror="alert('1')"> & más`);
    expect(lineasHtml).toEqual(["&#60;img src=x onerror=&#34;alert(&#39;1&#39;)&#34;&#62; &#38; más"]);
  });

  it("también escapa el texto que tiene color", async () => {
    expect(await html("\x1b[31m<b>\x1b[0m")).toBe('<span style="color:var(--ansi-1)">&#60;b&#62;</span>');
  });

  it("agrupa las letras seguidas con el mismo estilo", async () => {
    expect(await html("a\x1b[1;32mbc\x1b[0md")).toBe(
      'a<span style="color:var(--ansi-2);font-weight:700">bc</span>d',
    );
  });

  it("convierte los colores de 256 y los RGB", async () => {
    expect(await html("\x1b[38;5;12mx")).toContain("color:var(--ansi-12)");
    expect(await html("\x1b[38;5;16mx")).toContain("color:#000000");
    expect(await html("\x1b[38;5;110mx")).toContain("color:#87afd7");
    expect(await html("\x1b[38;5;231mx")).toContain("color:#ffffff");
    expect(await html("\x1b[38;5;232mx")).toContain("color:#080808");
    expect(await html("\x1b[38;5;255mx")).toContain("color:#eeeeee");
    expect(await html("\x1b[48;2;1;2;3mx")).toContain("background:#010203");
  });

  it("en video inverso intercambia texto y fondo", async () => {
    expect(await html("\x1b[7mx")).toContain("color:var(--fondo);background:var(--texto)");
    expect(await html("\x1b[31;44;7mx")).toContain("color:var(--ansi-4);background:var(--ansi-1)");
  });

  it("no muestra el texto oculto aunque tenga color", async () => {
    expect(await html("\x1b[31;8mclave")).toBe('<span style="color:transparent">clave</span>');
  });

  it("combina varias decoraciones en una sola regla", async () => {
    expect(await html("\x1b[4;9mx")).toContain("text-decoration:underline line-through");
  });

  it("une en una sola línea lo que la terminal partió por falta de ancho", async () => {
    const { lineasHtml, texto } = await capturar("abc defghij\r\nfin", 4);
    expect(texto).toBe("abc defghij\nfin");
    expect(lineasHtml).toHaveLength(2);
  });

  it("no duplica ni separa los caracteres de doble ancho", async () => {
    expect((await capturar("日本 ok")).texto).toBe("日本 ok");
  });

  it("saca las líneas vacías de las puntas y conserva las del medio", async () => {
    const { lineasHtml, texto } = await capturar("\r\n\r\nuno   \r\n\r\ndos\r\n\r\n");
    expect(texto).toBe("uno\n\ndos");
    expect(lineasHtml).toEqual(["uno", "", "dos"]);
  });

  it("conserva los espacios del final si tienen color de fondo", async () => {
    expect((await capturar("x\x1b[41m  \x1b[0m  ")).texto).toBe("x  ");
  });

  it("captura solo el rango pedido y aguanta límites fuera del buffer", async () => {
    const salida = "uno\r\ndos\r\ntres";
    expect((await capturar(salida, 40, 1, 2)).texto).toBe("dos");
    expect((await capturar(salida, 40, -5, 999)).texto).toBe("uno\ndos\ntres");
    expect(await capturar(salida, 40, 2, 2)).toEqual({ lineasHtml: [], texto: "" });
  });
});
