import type { DatosBloque } from "./bloques";

const LIMITE_SALIDA = 4000;
const CANCELADO = 130;

const RIESGOS = [
  /\b(remove-item|ri|rm|del|erase|rmdir|rd)\b[^\n|;]*(\s-r\w*|\s-fo\w*|\s\/s\b|\*)/i,
  /\bgit\s+push\b[^\n;]*\s(--force\b|--force-with-lease\b|-f\b|--delete\b|\+\S+)/i,
  /\bgit\s+(reset\s[^\n;]*--hard|clean\s[^\n;]*-\w*f|rm\s[^\n;]*-\w*r|filter-branch|filter-repo|branch\s+-D|stash\s+(drop|clear))/,
  /\bgit\s+(checkout\s+--\s|checkout\s+\.|restore\s)/i,
  /\b(format-volume|clear-disk|initialize-disk|diskpart|format(\.com)?\s+[a-z]:)/i,
  /\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i,
  /\bset-executionpolicy\b[^\n;]*(unrestricted|bypass|localmachine)/i,
  /\b(set-netfirewallprofile|netsh\s+advfirewall\s+set)\b/i,
  /\b(icacls|set-acl|grant-smbshareaccess|new-smbshare)\b/i,
  /\bset-mppreference\b[^\n;]*disable/i,
  /\b(docker\s+(system|volume|image)\s+prune|docker\s+compose\s+down\b[^\n;]*\s-v\b)/i,
  /\b(reg\s+delete|clear-content|stop-computer|restart-computer|shutdown)\b/i,
];

export function salidaRecortada(texto: string): string {
  return (texto.length > LIMITE_SALIDA ? `…${texto.slice(-LIMITE_SALIDA)}` : texto).trimEnd();
}

export function falloExplicable(datos: Pick<DatosBloque, "tipo" | "codigo">): boolean {
  return datos.tipo === "comando" && datos.codigo !== 0 && datos.codigo !== CANCELADO;
}

export function pedidoDeError(datos: Pick<DatosBloque, "comando" | "codigo" | "texto">, pregunta = ""): string {
  const bloque = `Bloque falló (exit ${datos.codigo}):\n> ${datos.comando}\n${salidaRecortada(datos.texto)}`;
  return pregunta ? `${bloque}\n\n${pregunta}` : bloque;
}

export function esRiesgoso(codigo: string): boolean {
  return RIESGOS.some((patron) => patron.test(codigo));
}
