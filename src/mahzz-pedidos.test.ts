import { describe, expect, it } from "vitest";
import { esRiesgoso, falloExplicable, pedidoDeError, salidaRecortada } from "./mahzz-pedidos";

describe("esRiesgoso", () => {
  it.each([
    "rm -rf node_modules",
    "Remove-Item .\\dist -Recurse",
    "Remove-Item .\\nota.txt -Force",
    "del *.log",
    "rd /s /q build",
    "git push --force origin main",
    "git push -f",
    "git push --force-with-lease",
    "git push origin +main",
    "git push origin --delete vieja",
    "git reset --hard HEAD~1",
    "git clean -fd",
    "git branch -D vieja",
    "git stash drop",
    "git checkout -- src/main.ts",
    "git checkout .",
    "git restore src/main.ts",
    "DROP TABLE usuarios",
    "delete from usuarios",
    "Set-ExecutionPolicy Bypass",
    "icacls C:\\datos /grant Todos:F",
    "docker system prune",
    "docker compose down -v",
    "Stop-Computer",
  ])("avisa con %s", (comando) => {
    expect(esRiesgoso(comando)).toBe(true);
  });

  it.each([
    "git status",
    "git push origin main",
    "git push -u origin main",
    "git reset --soft HEAD~1",
    "git branch -d unida",
    "git stash",
    "git checkout main",
    "npm run format",
    "Get-Process | Format-Table",
    "docker compose down",
    "select * from usuarios",
    "Get-ExecutionPolicy",
  ])("no molesta con %s", (comando) => {
    expect(esRiesgoso(comando)).toBe(false);
  });

  it("encuentra el comando riesgoso aunque no esté en la primera línea", () => {
    expect(esRiesgoso("cd proyecto\ngit status\ngit reset --hard")).toBe(true);
  });

  it("no mezcla las opciones de un comando con las del siguiente", () => {
    expect(esRiesgoso("del nota.txt; ls -Recurse")).toBe(false);
    expect(esRiesgoso("git push origin main\nls -f")).toBe(false);
  });
});

describe("falloExplicable", () => {
  it("solo ofrece explicar los comandos que fallaron de verdad", () => {
    expect(falloExplicable({ tipo: "comando", codigo: 1 })).toBe(true);
    expect(falloExplicable({ tipo: "comando", codigo: -1 })).toBe(true);
    expect(falloExplicable({ tipo: "comando", codigo: 0 })).toBe(false);
  });

  it("no cuenta como fallo un comando cancelado con Ctrl+C", () => {
    expect(falloExplicable({ tipo: "comando", codigo: 130 })).toBe(false);
  });
});

describe("salidaRecortada", () => {
  it("de una salida larga conserva el final, que es donde está el error", () => {
    const recortada = salidaRecortada(`inicio${"x".repeat(5000)}error final`);
    expect(recortada.startsWith("…x")).toBe(true);
    expect(recortada.endsWith("error final")).toBe(true);
    expect(recortada).toHaveLength(4001);
  });

  it("no recorta una salida que entra justa", () => {
    const justa = "x".repeat(4000);
    expect(salidaRecortada(justa)).toBe(justa);
  });

  it("saca los espacios y saltos del final", () => {
    expect(salidaRecortada("  error\n\n")).toBe("  error");
  });
});

describe("pedidoDeError", () => {
  const datos = { comando: "npm test", codigo: 2, texto: "falló una prueba\n" };

  it("arma el pedido con el código, el comando y la salida", () => {
    expect(pedidoDeError(datos)).toBe("Bloque falló (exit 2):\n> npm test\nfalló una prueba");
  });

  it("separa la pregunta del bloque con una línea en blanco", () => {
    expect(pedidoDeError(datos, "¿qué hago?")).toBe(
      "Bloque falló (exit 2):\n> npm test\nfalló una prueba\n\n¿qué hago?",
    );
  });
});
