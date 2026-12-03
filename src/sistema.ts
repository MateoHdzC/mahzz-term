interface TeclasModificadoras {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

export const esMac = /Macintosh|Mac OS X/.test(navigator.userAgent);

export const NOMBRE_SHELL = esMac ? "zsh" : "PowerShell";

export const SEPARADOR = esMac ? "/" : "\\";

if (esMac) document.documentElement.classList.add("mac");

export function conPrincipal(evento: TeclasModificadoras): boolean {
  return esMac ? evento.metaKey : evento.ctrlKey;
}

export function conCopia(evento: TeclasModificadoras): boolean {
  return esMac ? evento.altKey : evento.ctrlKey;
}

export function entreComillas(ruta: string): string {
  return `'${ruta.replaceAll("'", esMac ? "'\\''" : "''")}'`;
}

const TEXTOS_MAC: Record<string, [string, string]> = {
  "Automático (según Windows)": ["Automático (según macOS)", "Automatic (from macOS)"],
  "Se ve en la barra de la app, la barra de tareas y Alt+Tab. Con el tema MahzzTerm, los colores de la app siguen al logo.": [
    "Se ve en la barra de la app. Con el tema MahzzTerm, los colores de la app siguen al logo.",
    "Shown in the app bar. With the MahzzTerm theme, the app colors follow the logo.",
  ],
  "Se guardan cifrados y solo tu usuario de Windows puede leerlos.": [
    "Se guardan cifrados, con la clave en tu Llavero de macOS.",
    "They are encrypted, with the key stored in your macOS Keychain.",
  ],
  "La key se guarda cifrada con tu usuario de Windows, solo en esta PC.": [
    "La key se guarda cifrada en esta Mac, con la clave en tu Llavero.",
    "The key is stored encrypted on this Mac, protected by your Keychain.",
  ],
  "Lo podés recuperar desde la papelera de reciclaje de Windows.": [
    "Lo podés recuperar desde la Papelera.",
    "You can restore it from the Trash.",
  ],
  "Abrir con Windows": ["Abrir con la app predeterminada", "Open with the default app"],
  "Mostrar en el Explorador": ["Mostrar en Finder", "Show in Finder"],
  "Abrir con el programa de Windows": ["Abrir con la app predeterminada", "Open with the default app"],
  "No se pudo abrir PowerShell: {0}": ["No se pudo abrir zsh: {0}", "Could not open zsh: {0}"],
  "Mandar a la papelera (Supr)": ["Mandar a la Papelera (⌘⌫)", "Move to Trash (⌘⌫)"],
};

export function textoMac(texto: string, enIngles: boolean): string | undefined {
  return esMac ? TEXTOS_MAC[texto]?.[enIngles ? 1 : 0] : undefined;
}

export function teclasMac(texto: string): string {
  if (!esMac) return texto;
  return texto
    .replace(/Ctrl\+Shift\+([TNWD])\b/g, "⌘$1")
    .replace(/Ctrl\+Shift\+/g, "⇧⌘")
    .replace(/Ctrl\+(clic|click)/g, "⌘+$1")
    .replace(/Ctrl\+/g, "⌘")
    .replace(/\b(Supr|Del)\b/g, "fn+⌫");
}
