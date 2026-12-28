import { invoke } from "@tauri-apps/api/core";
import { ajustes } from "./ajustes";
import type { EntradaHistorial } from "./historial";
import { dia as claveDia } from "./registros";

export interface DiaActividad {
  horas: number[];
  segundos: number;
  comandos: number;
  errores: number;
  estimado: boolean;
}

export type Dias = Map<string, DiaActividad>;

interface DiaGuardado {
  horas?: Record<string, number>;
  comandos?: number;
  errores?: number;
}

export interface ActividadGuardada {
  epoca: number;
  dispositivos: Record<string, Record<string, DiaGuardado>>;
}

export interface Estadisticas {
  rachaActual: number;
  mejorRacha: number;
}

const PASO = 5000;
const GUARDADO = 30_000;
const QUIETO = 5 * 60_000;
const PAUSA_ESTIMADA = 10 * 60_000;
const COLA_ESTIMADA = 60_000;
const CANCELADO = 130;
const LIMITES_NIVEL = [3600, 2 * 3600, 4 * 3600];

let ultimoUso = 0;
let ultimoPaso = 0;
let pendiente = { dia: "", hora: 0, milisegundos: 0, comandos: 0, errores: 0 };

export async function guardarPendiente(): Promise<void> {
  const { dia, hora, milisegundos, comandos, errores } = pendiente;
  const segundos = Math.floor(milisegundos / 1000);
  if (segundos === 0 && comandos === 0) return;
  pendiente = { dia, hora, milisegundos: milisegundos - segundos * 1000, comandos: 0, errores: 0 };
  await invoke("sumar_actividad", { dia, hora, segundos, comandos, errores }).catch((error) => console.warn(error));
}

function ubicarPendiente(momento: number): void {
  const dia = claveDia(momento);
  const hora = new Date(momento).getHours();
  if (dia === pendiente.dia && hora === pendiente.hora) return;
  void guardarPendiente();
  pendiente = { dia, hora, milisegundos: 0, comandos: 0, errores: 0 };
}

export function contarComando(codigo: number): void {
  if (!ajustes().registrarActividad) return;
  ubicarPendiente(Date.now());
  pendiente.comandos++;
  if (codigo !== 0 && codigo !== CANCELADO) pendiente.errores++;
}

function medirPaso(): void {
  const ahora = Date.now();
  const paso = ahora - ultimoPaso;
  ultimoPaso = ahora;
  const suspendida = paso < 0 || paso > PASO * 3;
  if (suspendida || !document.hasFocus() || ahora - ultimoUso > QUIETO || !ajustes().registrarActividad) return;
  ubicarPendiente(ahora);
  pendiente.milisegundos += paso;
}

export function iniciarActividad(): void {
  const marcar = () => {
    ultimoUso = Date.now();
  };
  for (const tipo of ["keydown", "pointerdown", "pointermove", "wheel"]) {
    window.addEventListener(tipo, marcar, { capture: true, passive: true });
  }
  marcar();
  ultimoPaso = Date.now();
  setInterval(medirPaso, PASO);
  setInterval(() => void guardarPendiente(), GUARDADO);
  window.addEventListener("blur", () => void guardarPendiente());
}

function diaVacio(estimado: boolean): DiaActividad {
  return { horas: Array<number>(24).fill(0), segundos: 0, comandos: 0, errores: 0, estimado };
}

function diaDe(dias: Dias, clave: string, estimado: boolean): DiaActividad {
  const existente = dias.get(clave);
  if (existente) return existente;
  const nuevo = diaVacio(estimado);
  dias.set(clave, nuevo);
  return nuevo;
}

export function sumarDispositivos(guardada: ActividadGuardada): Dias {
  const dias: Dias = new Map();
  for (const dispositivo of Object.values(guardada.dispositivos)) {
    for (const [clave, registro] of Object.entries(dispositivo)) {
      const dia = diaDe(dias, clave, false);
      for (const [hora, segundos] of Object.entries(registro.horas ?? {})) {
        dia.horas[Number(hora)] += segundos;
        dia.segundos += segundos;
      }
      dia.comandos += registro.comandos ?? 0;
      dia.errores += registro.errores ?? 0;
    }
  }
  return dias;
}

export function estimarConHistorial(entradas: readonly EntradaHistorial[]): Dias {
  const dias: Dias = new Map();
  const ordenadas = [...entradas].sort((a, b) => a.fecha - b.fecha);
  ordenadas.forEach((entrada, indice) => {
    const dia = diaDe(dias, claveDia(entrada.fecha), true);
    const pausa = (ordenadas[indice + 1]?.fecha ?? Infinity) - entrada.fecha;
    const segundos = Math.round((pausa <= PAUSA_ESTIMADA ? pausa : COLA_ESTIMADA) / 1000);
    dia.horas[new Date(entrada.fecha).getHours()] += segundos;
    dia.segundos += segundos;
    dia.comandos++;
    if (entrada.codigo !== 0 && entrada.codigo !== CANCELADO) dia.errores++;
  });
  return dias;
}

export function reunirDias(guardada: ActividadGuardada, entradas: readonly EntradaHistorial[]): Dias {
  const medidos = sumarDispositivos(guardada);
  if (guardada.epoca > 0) return medidos;
  const primero = [...medidos.keys()].sort()[0] ?? "9999-12-31";
  for (const [clave, estimado] of estimarConHistorial(entradas)) {
    if (clave > primero) continue;
    if (clave < primero || estimado.segundos > (medidos.get(clave)?.segundos ?? 0)) medidos.set(clave, estimado);
  }
  return medidos;
}

export function nivelDe(dia: DiaActividad | undefined): number {
  if (!dia || (dia.segundos === 0 && dia.comandos === 0)) return 0;
  return 1 + LIMITES_NIVEL.filter((limite) => dia.segundos >= limite).length;
}

export function moverDias(fecha: Date, cantidad: number): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + cantidad);
}

export function fechaDeClave(clave: string): Date {
  const [anio, mes, dia] = clave.split("-").map(Number);
  return new Date(anio, mes - 1, dia);
}

export function calcularRachas(dias: Dias, hoy: Date): Estadisticas {
  const activo = (fecha: Date) => nivelDe(dias.get(claveDia(fecha.getTime()))) > 0;
  let rachaActual = 0;
  let cursor = activo(hoy) ? hoy : moverDias(hoy, -1);
  while (activo(cursor)) {
    rachaActual++;
    cursor = moverDias(cursor, -1);
  }
  let mejorRacha = 0;
  let seguidos = 0;
  let siguiente = "";
  for (const clave of [...dias.keys()].filter((actual) => nivelDe(dias.get(actual)) > 0).sort()) {
    seguidos = clave === siguiente ? seguidos + 1 : 1;
    siguiente = claveDia(moverDias(fechaDeClave(clave), 1).getTime());
    mejorRacha = Math.max(mejorRacha, seguidos);
  }
  return { rachaActual, mejorRacha };
}

export async function leerDias(entradas: readonly EntradaHistorial[]): Promise<Dias | null> {
  await guardarPendiente();
  const guardada = await invoke<ActividadGuardada | null>("leer_actividad");
  return guardada && reunirDias(guardada, entradas);
}

export async function borrarActividad(): Promise<void> {
  pendiente = { ...pendiente, milisegundos: 0, comandos: 0, errores: 0 };
  await invoke("borrar_actividad", { epoca: Date.now() });
  window.dispatchEvent(new Event("mahzz:datos-cambiados"));
}
