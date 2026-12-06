import { Asistencia, OrderStatus, PanelRole } from './panel.models';

export const ORDER_ABSENT_MESSAGE = 'Sigue en el laboratorio o no existe';
export const ORDER_READY_MESSAGE = 'Lista para recoger';
export const ORDER_DELIVERED_MESSAGE = 'Entregada';
export const APPOINTMENTS_EMPTY_MESSAGE = 'No hay citas en este rango';
export const NETWORK_ERROR_MESSAGE = 'No hay conexión con el servidor. Inténtalo de nuevo.';

const ASISTENCIA_LABEL: Record<Asistencia, string> = {
  CONFIRMO: 'Confirmó',
  LLEGO: 'Llegó',
  ASISTIO: 'Asistió',
  NO_ASISTIO: 'No asistió',
  CANCELO: 'Canceló',
};

export const ASISTENCIA_OPTIONS: { value: Asistencia | ''; label: string }[] = [
  { value: '', label: 'Sin estado' },
  { value: 'CONFIRMO', label: ASISTENCIA_LABEL.CONFIRMO },
  { value: 'LLEGO', label: ASISTENCIA_LABEL.LLEGO },
  { value: 'ASISTIO', label: ASISTENCIA_LABEL.ASISTIO },
  { value: 'NO_ASISTIO', label: ASISTENCIA_LABEL.NO_ASISTIO },
];

export function asistenciaLabel(value: Asistencia | null | undefined): string {
  if (!value) {
    return '';
  }
  return ASISTENCIA_LABEL[value] ?? value;
}

/** Estado de asistencia → clase de tono (colores suaves de marca, ver panel-citas.css). */
export function attendanceTone(value: string | null | undefined): string {
  const normalized = (value ?? '').trim().toUpperCase().replaceAll('Ó', 'O').replaceAll(' ', '_');
  if (normalized === 'CONFIRMO' || normalized === 'CONFIRMADO') {
    return 'tone-confirmado';
  }
  if (normalized === 'ASISTIO') {
    return 'tone-asistio';
  }
  if (normalized === 'NO_ASISTIO') {
    return 'tone-no-asistio';
  }
  if (normalized === 'LLEGO') {
    return 'tone-llego';
  }
  return '';
}

const ROLE_LABEL: Record<PanelRole, string> = {
  SUPER_ADMIN: 'Super administración',
  ADMIN: 'Administración',
  DOCTOR: 'Doctora',
  RECEPCION: 'Recepción',
  GESTOR_ORDENES: 'Gestión de órdenes',
  SIN_ACCESO: 'Sin acceso',
};

export function roleLabel(rol: PanelRole): string {
  return ROLE_LABEL[rol] ?? ROLE_LABEL.SIN_ACCESO;
}

export const NO_ACCESS_MESSAGE =
  'Tu usuario no tiene un rol que el panel reconozca, así que no puedes abrir ningún módulo. Pide a administración que revise tu acceso.';

export function originLabel(origen: 'BOT' | 'SHEET' | 'MANUAL'): string {
  return origen === 'BOT' ? 'WhatsApp' : 'Recepción';
}

export function orderStatusLabel(estado: OrderStatus): string {
  return estado === 'LISTA' ? 'Listo para entregar' : 'Entregada';
}

export function publicStatusMessage(body: { estado?: string | null; mensaje?: string | null }): string {
  const mensaje = body.mensaje?.trim();
  if (mensaje) {
    return mensaje;
  }
  if (body.estado === 'LISTA') {
    return ORDER_READY_MESSAGE;
  }
  if (body.estado === 'ENTREGADA') {
    return ORDER_DELIVERED_MESSAGE;
  }
  return ORDER_ABSENT_MESSAGE;
}

export function formatIsoDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) {
    return iso;
  }
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day));
}

/** «2026-12-07T08:00:00» (hora de Bogotá) → «el lunes 7 de diciembre a las 8:00 a. m.». */
export function formatNoticeTime(local: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!match) {
    return local;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  const dayText = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const hourText = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
  return `el ${dayText.replace(',', '')} a las ${hourText}`;
}

export function formatCop(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value);
}

const NAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);

/** Iniciales para el avatar: primera y última palabra significativa («Gestión de órdenes» → «GÓ»). */
export function initialsOf(nombre: string | null | undefined): string {
  const words = (nombre ?? '')
    .trim()
    .split(/\s+/)
    .filter((word) => word && !NAME_PARTICLES.has(word.toLocaleLowerCase('es-CO')));
  if (words.length === 0) {
    return '?';
  }
  const first = words[0].charAt(0);
  const last = words.length > 1 ? words[words.length - 1].charAt(0) : '';
  return (first + last).toLocaleUpperCase('es-CO');
}
