export const esMac = /Macintosh|Mac OS X/.test(navigator.userAgent);

export const SEPARADOR = esMac ? "/" : "\\";

if (esMac) document.documentElement.classList.add("mac");
