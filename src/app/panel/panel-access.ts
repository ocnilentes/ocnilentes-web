import {
  Consultorio,
  CreateOrderRequest,
  LabOrder,
  PanelModule,
  PanelPath,
  PanelRole,
  PanelUser,
  StaffRole,
} from './panel.models';

const BOGOTA = 'America/Bogota';

export function bogotaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BOGOTA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addIsoDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Sábado con el que empieza la semana de pago que contiene `iso` (sábado a viernes): a los vendedores
 * se les paga el sábado lo entregado hasta el viernes anterior.
 */
export function payWeekStart(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  // getUTCDay: domingo 0 … sábado 6. Días desde el último sábado (el mismo día si es sábado).
  return addIsoDays(iso, -((weekday + 1) % 7));
}

/**
 * Porcentaje de comisión escrito por el usuario («3», «2,5», «2.5»). null si no es un número mayor que 0
 * y máximo 100, con hasta dos decimales (la regla del servidor).
 */
export function parseRate(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) {
    return null;
  }
  const value = Number(text);
  return value > 0 && value <= 100 ? value : null;
}

export function appointmentRange(mode: 'hoy' | 'cinco', now = new Date()): { from: string; to: string } {
  const from = bogotaToday(now);
  return { from, to: mode === 'hoy' ? from : addIsoDays(from, 4) };
}

const CITAS: PanelModule = { path: 'citas', label: 'Citas' };
const BLOQUEOS: PanelModule = { path: 'bloqueos', label: 'Bloqueos' };
const ORDENES: PanelModule = { path: 'ordenes', label: 'Órdenes' };
const USUARIOS: PanelModule = { path: 'usuarios', label: 'Usuarios' };
const VENDEDORES: PanelModule = { path: 'vendedores', label: 'Vendedores' };
const COMISIONES: PanelModule = { path: 'comisiones', label: 'Comisiones' };

/** SUPER_ADMIN ve lo mismo que ADMIN. Un rol desconocido (`SIN_ACCESO`) no ve nada. */
export function modulesFor(rol: PanelRole): PanelModule[] {
  switch (rol) {
    case 'SUPER_ADMIN':
    case 'ADMIN':
      return [CITAS, BLOQUEOS, ORDENES, USUARIOS, VENDEDORES, COMISIONES];
    case 'DOCTOR':
    case 'RECEPCION':
      return [CITAS, BLOQUEOS];
    case 'GESTOR_ORDENES':
      return [ORDENES];
    default:
      return [];
  }
}

export function canOpen(rol: PanelRole, path: PanelPath): boolean {
  return modulesFor(rol).some((module) => module.path === path);
}

export function canEditAppointments(rol: PanelRole): boolean {
  return rol === 'SUPER_ADMIN' || rol === 'ADMIN' || rol === 'RECEPCION';
}

/** Crear y quitar bloqueos de agenda. La doctora solo los ve. */
export function canEditBlocks(rol: PanelRole): boolean {
  return rol === 'SUPER_ADMIN' || rol === 'ADMIN' || rol === 'RECEPCION';
}

const STAFF_ROLES: StaffRole[] = ['RECEPCION', 'DOCTOR', 'GESTOR_ORDENES'];
const ALL_ROLES: StaffRole[] = ['SUPER_ADMIN', 'ADMIN', ...STAFF_ROLES];

/**
 * Roles que `rol` puede asignar. Refleja la regla del servidor (que es quien la hace cumplir):
 * SUPER_ADMIN gestiona a todos; ADMIN solo a recepción, doctor y órdenes.
 */
export function assignableRoles(rol: PanelRole): StaffRole[] {
  if (rol === 'SUPER_ADMIN') {
    return [...ALL_ROLES];
  }
  if (rol === 'ADMIN') {
    return [...STAFF_ROLES];
  }
  return [];
}

/** ¿Puede `actor` editar, activar o cambiar la contraseña de un usuario con rol `target`? */
export function canManageRole(actor: PanelRole, target: PanelRole): boolean {
  return (assignableRoles(actor) as PanelRole[]).includes(target);
}

export function consultorioOf(user: PanelUser): Consultorio | null {
  return user.rol === 'DOCTOR' && (user.consultorio === 'A' || user.consultorio === 'B')
    ? user.consultorio
    : null;
}

export interface OrderFormValue {
  numeroOrden: string;
  laboratorio: string;
  fechaVenta: string;
  nombrePaciente: string;
  telefono: string;
  tipoLente: string;
  precio: string;
  casilla: string;
}

export function createOrderPayload(
  value: OrderFormValue,
): { payload: CreateOrderRequest } | { error: string } {
  const numeroOrden = value.numeroOrden.trim();
  const laboratorio = value.laboratorio.trim();
  const fechaVenta = value.fechaVenta.trim();
  const nombrePaciente = value.nombrePaciente.trim();
  const telefono = value.telefono.trim();
  const tipoLente = value.tipoLente.trim();
  const casilla = value.casilla.trim();

  if (!numeroOrden) {
    return { error: 'Escribe el número de orden.' };
  }
  if (!laboratorio || !fechaVenta || !nombrePaciente || !telefono || !tipoLente) {
    return { error: 'Completa los campos de la orden.' };
  }

  const precio = parseCop(value.precio);
  if (precio === null) {
    return { error: 'El precio debe ser un entero en pesos.' };
  }

  return {
    payload: {
      numeroOrden,
      laboratorio,
      fechaVenta,
      nombrePaciente,
      telefono,
      tipoLente,
      // El panel no registra el costo: viaja vacío (desconocido, no 0) para el futuro reporte de utilidad.
      costo: null,
      precio,
      casilla,
    },
  };
}

export type OrderField = keyof OrderFormValue;

export interface OrderRowIssue {
  key: string;
  /** Campos por corregir, en el orden de la hoja. */
  fields: OrderField[];
  /** El número ya está en otra fila de la hoja o entre las órdenes registradas. */
  duplicate: 'HOJA' | 'REGISTRADA' | null;
  message: string;
}

const REQUIRED_ORDER_FIELDS: [OrderField, string][] = [
  ['numeroOrden', 'el número de orden'],
  ['laboratorio', 'el laboratorio'],
  ['fechaVenta', 'la fecha de venta'],
  ['nombrePaciente', 'el paciente'],
  ['telefono', 'el teléfono'],
  ['tipoLente', 'el tipo de lente'],
  ['precio', 'el precio'],
];

/** Igual que Agendify: «oc-7» y « OC-7 » son la misma orden. */
function orderNumberKey(numero: string): string {
  return numero.trim().toUpperCase();
}

/**
 * Lo que falta corregir en la hoja, fila por fila (las vacías se ignoran). De un número repetido se
 * marca la segunda fila, que es la que sobra. `registered`: números ya guardados que se conocen.
 */
export function orderSheetIssues(
  rows: (OrderFormValue & { key: string })[],
  registered: string[] = [],
): OrderRowIssue[] {
  const saved = new Set(registered.map(orderNumberKey));
  const seen = new Set<string>();
  const issues: OrderRowIssue[] = [];
  rows.forEach((row, index) => {
    if (blankDraft(row)) {
      return;
    }
    const numero = orderNumberKey(row.numeroOrden);
    const missing = REQUIRED_ORDER_FIELDS.filter(([field]) => !row[field].trim());
    const fields = missing.map(([field]) => field);
    const problems: string[] = [];

    let duplicate: OrderRowIssue['duplicate'] = null;
    if (numero) {
      duplicate = seen.has(numero) ? 'HOJA' : saved.has(numero) ? 'REGISTRADA' : null;
      seen.add(numero);
    }
    if (duplicate) {
      fields.unshift('numeroOrden');
      problems.push(duplicate === 'HOJA' ? 'ya la escribiste en esta hoja' : 'ya está registrada en las órdenes de hoy');
    }
    if (missing.length > 0) {
      const names = new Intl.ListFormat('es').format(missing.map(([, name]) => name));
      problems.push(`${missing.length === 1 ? 'falta' : 'faltan'} ${names}`);
    }
    if (row.precio.trim() && parseCop(row.precio) === null) {
      fields.push('precio');
      problems.push('el precio debe ser un entero en pesos');
    }
    if (fields.length > 0) {
      const name = numero ? `Orden ${row.numeroOrden.trim()}` : `Fila nueva ${index + 1}`;
      issues.push({ key: row.key, fields, duplicate, message: `${name}: ${problems.join('; ')}.` });
    }
  });
  return issues;
}

export function ordersForDay(orders: LabOrder[], fecha: string, query = ''): LabOrder[] {
  const needle = query.trim().toLocaleLowerCase('es-CO');
  return orders.filter((order) => {
    if (order.fechaLlegada !== fecha) {
      return false;
    }
    if (!needle) {
      return true;
    }
    const nombre = order.nombrePaciente.toLocaleLowerCase('es-CO');
    const numero = order.numeroOrden.toLocaleLowerCase('es-CO');
    const id = order.id.toLocaleLowerCase('es-CO');
    return nombre.includes(needle) || numero.includes(needle) || id.includes(needle);
  });
}

export function pastOrderDays(orders: LabOrder[], today: string): { fecha: string; ordenes: LabOrder[] }[] {
  const grouped = new Map<string, LabOrder[]>();
  for (const order of orders) {
    if (!order.fechaLlegada || order.fechaLlegada >= today) {
      continue;
    }
    const current = grouped.get(order.fechaLlegada) ?? [];
    current.push(order);
    grouped.set(order.fechaLlegada, current);
  }
  return [...grouped.entries()]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([fecha, ordenes]) => ({ fecha, ordenes }));
}

export function formatMiles(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (!digits) {
    return '';
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function blankDraft(value: OrderFormValue): boolean {
  return [
    value.numeroOrden,
    value.laboratorio,
    value.fechaVenta,
    value.nombrePaciente,
    value.telefono,
    value.tipoLente,
    value.precio,
    value.casilla,
  ].every((field) => field.trim() === '');
}

function parseCop(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}(\.\d{3})*$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed.replace(/\./g, ''));
  return Number.isSafeInteger(value) ? value : null;
}
