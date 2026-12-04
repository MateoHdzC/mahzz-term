const DEMORA = 500;
const MARGEN = 8;
const SEPARACION = 8;
const ID_GLOBO = "globo-ayuda";

let globo: HTMLDivElement | null = null;
let actual: HTMLElement | null = null;
let temporizador = 0;

function migrar(elemento: Element): void {
  if (elemento instanceof HTMLIFrameElement) return;
  const titulo = elemento.getAttribute("title");
  if (titulo === null) return;
  elemento.removeAttribute("title");
  const generada = elemento.hasAttribute("data-tooltip-etiqueta");
  if (titulo.trim() === "") {
    elemento.removeAttribute("data-tooltip");
    if (generada) {
      elemento.removeAttribute("aria-label");
      elemento.removeAttribute("data-tooltip-etiqueta");
    }
    return;
  }
  elemento.setAttribute("data-tooltip", titulo);
  if (generada || (!elemento.hasAttribute("aria-label") && !elemento.textContent?.trim())) {
    elemento.setAttribute("aria-label", titulo);
    elemento.setAttribute("data-tooltip-etiqueta", "");
  }
}

function migrarArbol(raiz: Element): void {
  migrar(raiz);
  raiz.querySelectorAll("[title]").forEach(migrar);
}

function obtenerGlobo(): HTMLDivElement {
  if (globo) return globo;
  const creado = document.createElement("div");
  creado.id = ID_GLOBO;
  creado.className = "globo-ayuda";
  creado.setAttribute("role", "tooltip");
  document.body.append(creado);
  globo = creado;
  return creado;
}

function ocultar(): void {
  clearTimeout(temporizador);
  actual?.removeAttribute("aria-describedby");
  actual = null;
  globo?.classList.remove("globo-ayuda--visible");
}

function mostrar(elemento: HTMLElement): void {
  const texto = elemento.getAttribute("data-tooltip");
  if (!texto || !elemento.isConnected) return;
  const caja = obtenerGlobo();
  caja.textContent = texto;
  caja.style.left = "0px";
  caja.style.top = "0px";
  const ancla = elemento.getBoundingClientRect();
  const ancho = caja.offsetWidth;
  const alto = caja.offsetHeight;
  const izquierda = Math.max(MARGEN, Math.min(ancla.left + ancla.width / 2 - ancho / 2, window.innerWidth - ancho - MARGEN));
  let arriba = ancla.bottom + SEPARACION;
  if (arriba + alto > window.innerHeight - MARGEN) arriba = ancla.top - alto - SEPARACION;
  arriba = Math.max(MARGEN, Math.min(arriba, window.innerHeight - alto - MARGEN));
  caja.style.left = `${izquierda}px`;
  caja.style.top = `${arriba}px`;
  caja.classList.add("globo-ayuda--visible");
  elemento.setAttribute("aria-describedby", ID_GLOBO);
}

function programar(elemento: HTMLElement): void {
  if (elemento === actual) return;
  ocultar();
  actual = elemento;
  temporizador = window.setTimeout(() => mostrar(elemento), DEMORA);
}

function buscar(destino: EventTarget | null): HTMLElement | null {
  return destino instanceof Element ? destino.closest<HTMLElement>("[data-tooltip]") : null;
}

export function iniciarTooltips(): void {
  migrarArbol(document.documentElement);
  new MutationObserver((cambios) => {
    for (const cambio of cambios) {
      if (cambio.type === "attributes") migrar(cambio.target as Element);
      else cambio.addedNodes.forEach((nodo) => nodo instanceof Element && migrarArbol(nodo));
    }
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["title"],
  });

  document.addEventListener("mouseover", (evento) => {
    const elemento = buscar(evento.target);
    if (elemento) programar(elemento);
  });
  document.addEventListener("mouseout", (evento) => {
    if (!actual) return;
    const destino = evento.relatedTarget;
    if (destino instanceof Node && actual.contains(destino)) return;
    ocultar();
  });
  document.addEventListener("focusin", (evento) => {
    const elemento = buscar(evento.target);
    if (elemento?.matches(":focus-visible")) programar(elemento);
  });
  document.addEventListener("focusout", ocultar);
  document.addEventListener("click", ocultar, true);
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape") ocultar();
  }, true);
  document.addEventListener("scroll", ocultar, { capture: true, passive: true });
  window.addEventListener("blur", ocultar);
}
