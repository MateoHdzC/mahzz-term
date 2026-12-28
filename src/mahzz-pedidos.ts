import type { DatosBloque } from "./bloques";

const LIMITE_SALIDA = 4000;
const CANCELADO = 130;

const RIESGOS = [
  /(?<!-)\b(remove-item|ri|rm|del|erase|rmdir|rd)\b(?!-)[^\n|;]*(\s-r\w*|\s-[dfivwx]*[rf][dfivwxr]*\b|\s--(recursive|force)\b|\s-fo\w*|\s\/s\b|\*)/i,
  /(?<!\|)\|(?!\|)\s*((xargs|foreach-object|foreach|%)[^\n|;]*[\s{])?(remove-item|ri|rm|del|erase|rmdir|rd)\b(?!-)/i,
  /\bfind\b[^\n|;]*\s(-delete\b|-exec(dir)?\s+rm\b)/i,
  /\bgit(\s+-c\s+\S+)?\s+push\b[^\n;|&]*\s(--(force|force-with-lease|delete|mirror|prune)\b|-[a-z]{0,3}[fd][a-z]{0,3}\b|["']?[+:]\S+)/i,
  /\bgit\s+(reset\s[^\n;]*--hard|clean\s[^\n;]*-\w*f|rm\s[^\n;]*-\w*r|filter-branch|filter-repo|branch\b[^\n;|&]*\s-[a-zA-Z]{0,3}D[a-zA-Z]{0,3}\b|stash\s+(drop|clear))/,
  /\bgit\s+branch\b(?=[^\n;|&]*\s(-[a-z]{0,3}d[a-z]{0,3}\b|--delete\b))(?=[^\n;|&]*\s(-[a-z]{0,3}f[a-z]{0,3}\b|--force\b))/,
  /\bgit\s+(checkout\s+--\s|checkout\s+\.|restore\s)/i,
  /\b(format-volume|clear-disk|initialize-disk|diskpart|format(\.com)?\s+[a-z]:)/i,
  /\b(drop\s+(table|database|schema)|truncate\s+table|delete\s+from)\b/i,
  /\bset-executionpolicy\b[^\n;]*(unrestricted|bypass|localmachine)/i,
  /\b(set-netfirewallprofile|netsh\s+advfirewall\s+set)\b/i,
  /\b(icacls|set-acl|grant-smbshareaccess|new-smbshare)\b/i,
  /\bset-mppreference\b[^\n;]*disable/i,
  /\b(docker\s+(system|volume|image)\s+prune|docker(-|\s+)compose\b[^\n;|&]*\sdown\b[^\n;|&]*\s(-v\b|--volumes\b))/i,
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
