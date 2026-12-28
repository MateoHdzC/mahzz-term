import {
  calcularRachas,
  fechaDeClave,
  leerDias,
  moverDias,
  nivelDe,
  type DiaActividad,
  type Dias,
} from "./actividad";
import { iniciarSesion, perfilActual } from "./cuenta";
import { entradasHistorial } from "./historial";
import { idiomaWeb, t } from "./i18n";
import { dia as claveDia } from "./registros";

type CrearLista = (opciones: [string, string][], valor: string, alCambiar: (valor: string) => void) => HTMLElement;

const SEMANAS = 53;
const ULTIMO_ANIO = "ultimo";
const PRIMER_DIA = idiomaWeb() === "en" ? 0 : 1;
const NIVELES = [
  t("Sin actividad"),
  t("Menos de 1 h"),
  t("De 1 a 2 h"),
  t("De 2 a 4 h"),
  t("4 h o más"),
];

function crear(etiqueta: string, clase: string, texto = ""): HTMLElement {
  const elemento = document.createElement(etiqueta);
  elemento.className = clase;
  elemento.textContent = texto;
  return elemento;
}

function formatear(fecha: Date, opciones: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(idiomaWeb(), opciones).format(fecha);
}

function textoDuracion(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  if (minutos === 0) return segundos > 0 ? t("menos de 1 min") : "0 min";
  const horas = Math.floor(minutos / 60);
  if (horas === 0) return `${minutos} min`;
  return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
}

function textoCantidad(cantidad: number, uno: string, varios: string): string {
  return cantidad === 1 ? t(uno) : t(varios, cantidad.toLocaleString(idiomaWeb()));
}

function resumenDia(dia: DiaActividad | undefined): string {
  if (!dia || nivelDe(dia) === 0) return t("Sin actividad");
  const partes = [textoDuracion(dia.segundos), textoCantidad(dia.comandos, "1 comando", "{0} comandos")];
  if (dia.errores > 0) partes.push(t("{0} con error", dia.errores));
  return `${dia.estimado ? "≈ " : ""}${partes.join(" · ")}`;
}

function limitesPeriodo(periodo: string, hoy: Date): [Date, Date] {
  if (periodo !== ULTIMO_ANIO) return [new Date(Number(periodo), 0, 1), new Date(Number(periodo), 11, 31)];
  const inicioSemana = moverDias(hoy, -((hoy.getDay() - PRIMER_DIA + 7) % 7));
  return [moverDias(inicioSemana, -(SEMANAS - 1) * 7), hoy];
}

function dibujarMapa(dias: Dias, periodo: string, hoy: Date, elegido: string, alElegir: (clave: string) => void): HTMLElement {
  const [desde, hasta] = limitesPeriodo(periodo, hoy);
  const inicio = moverDias(desde, -((desde.getDay() - PRIMER_DIA + 7) % 7));
  const mapa = crear("div", "mapa");
  mapa.setAttribute("role", "group");
  mapa.setAttribute("aria-label", t("Mapa de actividad"));

  for (const fila of [0, 2, 4]) {
    const nombre = crear("span", "mapa__semana", formatear(moverDias(inicio, fila), { weekday: "short" }).replace(".", ""));
    nombre.style.gridRow = String(fila + 2);
    mapa.append(nombre);
  }

  const celdas = new Map<string, HTMLButtonElement>();
  let mesAnterior = -1;
  let columnaMes = -9;
  let etiquetaMes: HTMLElement | undefined;
  let columnas = 0;
  for (let fecha = inicio, indice = 0; fecha <= hasta; fecha = moverDias(fecha, 1), indice++) {
    const columna = Math.floor(indice / 7) + 2;
    columnas = columna - 1;
    if (fecha < desde) continue;
    if (fecha.getMonth() !== mesAnterior) {
      if (columna - columnaMes < 3) etiquetaMes?.remove();
      etiquetaMes = crear("span", "mapa__mes", formatear(fecha, { month: "short" }).replace(".", ""));
      etiquetaMes.style.gridColumn = `${columna} / span 3`;
      mapa.append(etiquetaMes);
      columnaMes = columna;
      mesAnterior = fecha.getMonth();
    }
    const clave = claveDia(fecha.getTime());
    const celda = document.createElement("button");
    celda.type = "button";
    celda.className = "mapa__dia";
    celda.dataset.nivel = String(nivelDe(dias.get(clave)));
    celda.style.gridColumn = String(columna);
    celda.style.gridRow = String((indice % 7) + 2);
    celda.style.setProperty("--columna", String(columna));
    celda.disabled = fecha > hoy;
    celda.tabIndex = -1;
    if (clave === claveDia(hoy.getTime())) celda.classList.add("mapa__dia--hoy");
    celda.setAttribute(
      "aria-label",
      `${formatear(fecha, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}: ${resumenDia(dias.get(clave))}`,
    );
    celda.addEventListener("click", () => elegir(clave));
    celdas.set(clave, celda);
    mapa.append(celda);
  }
  mapa.style.setProperty("--columnas", String(columnas));

  let actual = "";
  const elegir = (clave: string) => {
    const celda = celdas.get(clave);
    if (!celda || celda.disabled) return;
    const anterior = celdas.get(actual);
    if (anterior) {
      anterior.tabIndex = -1;
      anterior.removeAttribute("aria-current");
    }
    actual = clave;
    celda.tabIndex = 0;
    celda.setAttribute("aria-current", "date");
    alElegir(clave);
  };
  mapa.addEventListener("keydown", (evento) => {
    const salto = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[evento.key];
    if (!salto) return;
    evento.preventDefault();
    elegir(claveDia(moverDias(fechaDeClave(actual), salto).getTime()));
    celdas.get(actual)?.focus();
  });
  elegir(celdas.has(elegido) && !celdas.get(elegido)?.disabled ? elegido : claveDia(desde.getTime()));
  return mapa;
}

function dibujarLeyenda(): HTMLElement {
  const leyenda = crear("div", "actividad__leyenda");
  leyenda.append(crear("span", "", t("Menos")));
  NIVELES.forEach((nombre, nivel) => {
    const muestra = crear("span", "mapa__dia");
    muestra.dataset.nivel = String(nivel);
    muestra.title = nombre;
    leyenda.append(muestra);
  });
  leyenda.append(crear("span", "", t("Más")));
  return leyenda;
}

function dibujarDetalle(clave: string, dia: DiaActividad | undefined): HTMLElement[] {
  const fecha = fechaDeClave(clave);
  const anio = fecha.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  const titulo = crear("strong", "actividad__fecha", formatear(fecha, { weekday: "long", day: "numeric", month: "long", year: anio }));
  const resumen = crear("span", "actividad__resumen", resumenDia(dia));
  const encabezado = crear("div", "actividad__encabezado");
  encabezado.append(titulo, resumen);
  if (!dia || nivelDe(dia) === 0) return [encabezado];

  const barras = crear("div", "actividad__horas");
  barras.setAttribute("aria-hidden", "true");
  const tope = Math.max(...dia.horas, 1);
  dia.horas.forEach((segundos, hora) => {
    const columna = crear("div", "actividad__hora");
    columna.title = `${hora}:00 · ${textoDuracion(segundos)}`;
    const barra = crear("span", "actividad__barra");
    barra.style.height = segundos > 0 ? `${Math.max(8, (segundos / tope) * 100)}%` : "0";
    columna.append(barra);
    if (hora % 6 === 0) columna.append(crear("span", "actividad__marca", `${hora} h`));
    barras.append(columna);
  });
  const partes = [encabezado, barras];
  if (dia.estimado) partes.push(crear("div", "ajuste__ayuda", t("≈ Calculado con tu historial de comandos, de antes de que MahzzTerm midiera el tiempo.")));
  return partes;
}

function dibujarDatos(dias: Dias, periodo: string, hoy: Date): HTMLElement {
  const [desde, hasta] = limitesPeriodo(periodo, hoy).map((fecha) => claveDia(fecha.getTime()));
  const delPeriodo = [...dias].filter(([clave]) => clave >= desde && clave <= hasta);
  const total = delPeriodo.reduce((suma, [, dia]) => suma + dia.segundos, 0);
  const horas = Array.from({ length: 24 }, (_, hora) => delPeriodo.reduce((suma, [, dia]) => suma + dia.horas[hora], 0));
  const horaPico = horas.indexOf(Math.max(...horas));
  const mejor = delPeriodo.reduce<[string, DiaActividad] | null>(
    (record, actual) => (actual[1].segundos > (record?.[1].segundos ?? 0) ? actual : record),
    null,
  );
  const { rachaActual, mejorRacha } = calcularRachas(dias, hoy);

  const datos: [string, string, string][] = [
    [t("Tiempo total"), textoDuracion(total), textoCantidad(delPeriodo.filter(([, dia]) => nivelDe(dia) > 0).length, "1 día activo", "{0} días activos")],
    [t("Racha actual"), textoCantidad(rachaActual, "1 día", "{0} días"), t("Mejor: {0}", textoCantidad(mejorRacha, "1 día", "{0} días"))],
    [t("Tu mejor día"), mejor ? textoDuracion(mejor[1].segundos) : "–", mejor ? formatear(fechaDeClave(mejor[0]), { day: "numeric", month: "short", year: "numeric" }) : ""],
    [t("Tu hora pico"), total > 0 ? `${horaPico}:00` : "–", total > 0 ? t("Cuando más usás MahzzTerm") : ""],
  ];
  const grupo = crear("div", "actividad__datos");
  for (const [nombre, valor, detalle] of datos) {
    const dato = crear("div", "actividad__dato");
    dato.append(crear("span", "actividad__nombre", nombre), crear("strong", "actividad__valor", valor), crear("span", "actividad__nota", detalle));
    grupo.append(dato);
  }
  return grupo;
}

function dibujarBloqueada(hoy: Date): HTMLElement {
  const muestra: Dias = new Map();
  for (let indice = 0; indice < SEMANAS * 7; indice++) {
    const onda = Math.sin(indice * 0.35) + Math.sin(indice * 1.7) + Math.sin(indice * 0.05);
    const segundos = Math.max(0, Math.round(onda * 6500));
    muestra.set(claveDia(moverDias(hoy, -indice).getTime()), { horas: [], segundos, comandos: 0, errores: 0, estimado: false });
  }
  const fondo = crear("div", "actividad__muestra");
  fondo.inert = true;
  fondo.append(dibujarMapa(muestra, ULTIMO_ANIO, hoy, "", () => undefined));

  const invitacion = crear("div", "actividad__invitacion");
  const entrar = crear("button", "boton boton--principal", t("Iniciar sesión con Google")) as HTMLButtonElement;
  entrar.type = "button";
  entrar.addEventListener("click", () => void iniciarSesion());
  invitacion.append(
    crear("strong", "actividad__fecha", t("Mirá cuánto usás MahzzTerm")),
    crear("p", "ajuste__ayuda", t("Iniciá sesión con Google para activar tu mapa. Se junta lo de todas tus computadoras y no se pierde si reinstalás.")),
    entrar,
  );
  const bloqueada = crear("div", "actividad__bloqueada");
  bloqueada.append(fondo, invitacion);
  return bloqueada;
}

export async function dibujarActividad(crearLista: CrearLista): Promise<HTMLElement> {
  const ahora = new Date();
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const dias = perfilActual() && (await leerDias(entradasHistorial()));
  if (!dias) return dibujarBloqueada(hoy);

  const contenedor = crear("div", "actividad");
  const cuerpo = crear("div", "actividad__cuerpo");
  const dibujar = (periodo: string) => {
    const detalle = crear("div", "actividad__detalle");
    detalle.setAttribute("aria-live", "polite");
    const mapa = dibujarMapa(dias, periodo, hoy, claveDia(hoy.getTime()), (clave) => {
      detalle.replaceChildren(...dibujarDetalle(clave, dias.get(clave)));
    });
    const marco = crear("div", "actividad__marco");
    marco.append(mapa);
    cuerpo.replaceChildren(dibujarDatos(dias, periodo, hoy), marco, dibujarLeyenda(), detalle);
    requestAnimationFrame(() => {
      marco.scrollLeft = marco.scrollWidth;
    });
  };
  const anios = [...new Set([...dias.keys()].map((clave) => clave.slice(0, 4)))].sort().reverse();
  const cabecera = crear("div", "actividad__cabecera");
  cabecera.append(
    crear("p", "ajuste__ayuda", t("Cuanto más usás MahzzTerm en un día, más color toma. Cuenta el tiempo con la app al frente y en uso.")),
    crearLista([[ULTIMO_ANIO, t("Últimos 12 meses")], ...anios.map((anio): [string, string] => [anio, anio])], ULTIMO_ANIO, dibujar),
  );
  contenedor.append(cabecera, cuerpo);
  dibujar(ULTIMO_ANIO);
  return contenedor;
}
