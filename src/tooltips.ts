const RETRASO = 350;
const SEPARACION = 8;
const MARGEN = 6;

const globo = document.createElement("div");
globo.className = "tooltip";
globo.setAttribute("aria-hidden", "true");
globo.setAttribute("popover", "manual");

let actual: HTMLElement | null = null;
let tituloGuardado = "";
let temporizador = 0;

function textoDe(elemento: HTMLElement): string {
  const titulo = elemento.title.trim();
  if (titulo) return titulo;
  const tieneTexto = Boolean(elemento.textContent?.trim());
  return tieneTexto ? "" : (elemento.getAttribute("aria-label") ?? "");
}

function ocultar(): void {
  clearTimeout(temporizador);
  if (actual && tituloGuardado && !actual.title) actual.title = tituloGuardado;
  actual = null;
  tituloGuardado = "";
  globo.classList.remove("tooltip--visible");
  if (globo.isConnected) globo.hidePopover?.();
  globo.remove();
}

function ubicar(elemento: HTMLElement): void {
  const caja = elemento.getBoundingClientRect();
  const { width, height } = globo.getBoundingClientRect();
  const abajo = caja.bottom + SEPARACION;
  const entraAbajo = abajo + height + MARGEN <= window.innerHeight;
  const centro = caja.left + caja.width / 2 - width / 2;
  const izquierda = Math.max(MARGEN, Math.min(centro, window.innerWidth - width - MARGEN));
  globo.style.left = `${izquierda}px`;
  globo.style.top = `${Math.max(MARGEN, entraAbajo ? abajo : caja.top - height - SEPARACION)}px`;
}

function mostrar(elemento: HTMLElement, texto: string): void {
  if (!elemento.isConnected) return ocultar();
  globo.textContent = texto;
  document.body.append(globo);
  globo.showPopover?.();
  ubicar(elemento);
  globo.classList.add("tooltip--visible");
}

function preparar(destino: EventTarget | null): void {
  if (!(destino instanceof Element)) return;
  const elemento = destino.closest<HTMLElement>("[title], button[aria-label]");
  if (actual?.contains(destino) && !actual.title && (!elemento || elemento.contains(actual))) return;
  ocultar();
  if (!elemento || elemento instanceof HTMLIFrameElement) return;
  const texto = textoDe(elemento);
  if (!texto) return;
  actual = elemento;
  tituloGuardado = elemento.title;
  elemento.removeAttribute("title");
  temporizador = window.setTimeout(() => mostrar(elemento, texto), RETRASO);
}

export function iniciarTooltips(): void {
  document.addEventListener("pointerover", (evento) => {
    if (evento.pointerType !== "touch") preparar(evento.target);
  });
  document.addEventListener("focusin", (evento) => {
    if (evento.target instanceof Element && evento.target.matches("button:focus-visible")) preparar(evento.target);
  });
  document.documentElement.addEventListener("pointerleave", ocultar);
  for (const tipo of ["pointerdown", "keydown", "wheel", "focusout"]) {
    document.addEventListener(tipo, ocultar, { capture: true, passive: true });
  }
  window.addEventListener("blur", ocultar);
}
