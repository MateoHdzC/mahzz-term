import { invoke } from "@tauri-apps/api/core";
import type { ITheme } from "@xterm/xterm";
import { ajustes, type Logo } from "./ajustes";
import { conLayout, fuenteTerminal, layoutConFondo, tamanoTerminal } from "./layouts";

const avisarCambio = () => window.dispatchEvent(new Event("mahzz:datos-cambiados"));

export const CLAVES_COLOR = [
  "fondo",
  "barra",
  "elevado",
  "borde",
  "texto",
  "textoSuave",
  "acento",
  "acentoClaro",
] as const;

export type ClaveColor = (typeof CLAVES_COLOR)[number];

export interface Tema {
  id: string;
  nombre: string;
  colores: Record<ClaveColor, string>;
  ansi: string[];
}

const VARIABLES: Record<ClaveColor, string> = {
  fondo: "--fondo",
  barra: "--fondo-barra",
  elevado: "--fondo-elevado",
  borde: "--borde",
  texto: "--texto",
  textoSuave: "--texto-suave",
  acento: "--acento",
  acentoClaro: "--acento-claro",
};

export const TEMA_MAHZZ: Tema = {
  id: "mahzz",
  nombre: "MahzzTerm",
  colores: {
    fondo: "#050507",
    barra: "#000000",
    elevado: "#100e16",
    borde: "#1f1a2b",
    texto: "#e4e2ec",
    textoSuave: "#9a98a8",
    acento: "#8b45ff",
    acentoClaro: "#c9a6ff",
  },
  ansi: [
    "#1a1820", "#ff6b81", "#6fdc9c", "#f4c96b", "#74a7ff", "#b98aff", "#62d6e8", "#d5d3de",
    "#6d6b7a", "#ff8fa0", "#93ebb7", "#f9dc96", "#9cc1ff", "#d0b0ff", "#8ce6f2", "#f6f5fa",
  ],
};

export const TEMA_MAHZZ_CLARO: Tema = {
  id: "mahzz-claro",
  nombre: "MahzzTerm claro",
  colores: {
    fondo: "#fbfafd",
    barra: "#f1eff6",
    elevado: "#ffffff",
    borde: "#e2ddec",
    texto: "#1d1a26",
    textoSuave: "#6b6779",
    acento: "#7a35f0",
    acentoClaro: "#6a2fd6",
  },
  ansi: [
    "#2a2733", "#d62e4c", "#1f9a5a", "#a86b00", "#2763d6", "#7a35f0", "#0f8aa0", "#5e5a6b",
    "#8a8698", "#e8425f", "#24b36a", "#c27f00", "#3b78ec", "#8f4dff", "#14a3bc", "#1d1a26",
  ],
};

const BASES = new Set([TEMA_MAHZZ.id, TEMA_MAHZZ_CLARO.id]);

export function esTemaBase(id: string): boolean {
  return BASES.has(id);
}

let temas: Tema[] = [TEMA_MAHZZ, TEMA_MAHZZ_CLARO];

function esValido(tema: Tema): boolean {
  return (
    typeof tema?.id === "string" &&
    typeof tema.nombre === "string" &&
    Array.isArray(tema.ansi) &&
    tema.ansi.length === 16 &&
    CLAVES_COLOR.every((clave) => typeof tema.colores?.[clave] === "string")
  );
}

export async function cargarTemas(): Promise<void> {
  const propios = await invoke<Tema[]>("leer_temas");
  temas = [TEMA_MAHZZ, TEMA_MAHZZ_CLARO, ...propios.filter((tema) => esValido(tema) && !BASES.has(tema.id))];
}

export function listaTemas(): readonly Tema[] {
  return temas;
}

export function temaActual(): Tema {
  return temas.find((tema) => tema.id === ajustes().tema) ?? TEMA_MAHZZ;
}

const COLORES_LOGO: Record<Exclude<Logo, "clasico">, { acento: string; acentoClaro: string }> = {
  azul: { acento: "#1a8fe3", acentoClaro: "#7fe3f5" },
  oceano: { acento: "#2f6fe8", acentoClaro: "#6fe0c8" },
  esmeralda: { acento: "#17b885", acentoClaro: "#8bf0cf" },
  hielo: { acento: "#5b8fd6", acentoClaro: "#cfe6ff" },
  aurora: { acento: "#25b4c4", acentoClaro: "#b7a4ff" },
};

function mezclar(base: string, color: string, cantidad: number): string {
  const canal = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(canal(base, i) + (canal(color, i) - canal(base, i)) * cantidad))
    .map((valor) => valor.toString(16).padStart(2, "0"))
    .join("")}`;
}

function conColoresDelLogo(tema: Tema): Tema {
  const logo = ajustes().logo;
  if (!BASES.has(tema.id) || logo === "clasico") return tema;
  const { acento, acentoClaro } = COLORES_LOGO[logo];
  if (tema.id === TEMA_MAHZZ_CLARO.id) {
    return {
      ...tema,
      colores: {
        ...tema.colores,
        acento: mezclar(acento, "#000000", 0.12),
        acentoClaro: mezclar(acento, "#000000", 0.25),
        barra: mezclar("#f1f1f4", acento, 0.05),
        borde: mezclar("#e2e2e8", acento, 0.12),
      },
    };
  }
  return {
    ...tema,
    colores: {
      ...tema.colores,
      acento,
      acentoClaro,
      elevado: mezclar("#0d0d10", acento, 0.06),
      borde: mezclar("#18181d", acento, 0.14),
    },
  };
}

export function aplicarTema(base: Tema = temaActual()): void {
  const tema = conLayout(conColoresDelLogo(base));
  const raiz = document.documentElement.style;
  for (const clave of CLAVES_COLOR) raiz.setProperty(VARIABLES[clave], tema.colores[clave]);
  tema.ansi.forEach((color, indice) => raiz.setProperty(`--ansi-${indice}`, color));
  raiz.setProperty("--fuente-mono", fuenteTerminal());
  raiz.setProperty("--tamano-mono", `${tamanoTerminal()}px`);
  document.documentElement.dataset.estilo = ajustes().estilo;
  document.documentElement.dataset.modo = esClaro(tema.colores.fondo) ? "claro" : "oscuro";
}

function esClaro(hex: string): boolean {
  const canal = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2) > 0.5;
}

export function temaTerminal(base: Tema = temaActual()): ITheme {
  const tema = conLayout(conColoresDelLogo(base));
  const [black, red, green, yellow, blue, magenta, cyan, white] = tema.ansi;
  const [brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite] =
    tema.ansi.slice(8);
  return {
    background: layoutConFondo() ? "#00000000" : tema.colores.fondo,
    foreground: tema.colores.texto,
    cursor: tema.colores.acentoClaro,
    cursorAccent: tema.colores.fondo,
    selectionBackground: `${tema.colores.acento}55`,
    selectionInactiveBackground: `${tema.colores.acento}2e`,
    scrollbarSliderBackground: `${tema.colores.acento}40`,
    scrollbarSliderHoverBackground: `${tema.colores.acento}70`,
    scrollbarSliderActiveBackground: `${tema.colores.acento}a0`,
    black, red, green, yellow, blue, magenta, cyan, white,
    brightBlack, brightRed, brightGreen, brightYellow, brightBlue, brightMagenta, brightCyan, brightWhite,
  };
}

export async function guardarTema(tema: Tema): Promise<void> {
  await invoke("guardar_tema", { id: tema.id, tema });
  temas = [...temas.filter((actual) => actual.id !== tema.id), tema];
  avisarCambio();
}

export async function borrarTema(id: string): Promise<void> {
  await invoke("borrar_tema", { id });
  temas = temas.filter((tema) => tema.id !== id);
  avisarCambio();
}
