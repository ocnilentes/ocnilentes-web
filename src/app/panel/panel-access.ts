import {
  Consultorio,
  CreateOrderRequest,
  LabOrder,
  OrderStatus,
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
const HORARIOS: PanelModule = { path: 'horarios', label: 'Horarios' };
const ORDENES: PanelModule = { path: 'ordenes', label: 'Órdenes' };
const USUARIOS: PanelModule = { path: 'usuarios', label: 'Usuarios' };
const VENDEDORES: PanelModule = { path: 'vendedores', label: 'Vendedores' };
/** Agrupa los reportes; cada uno es una pestaña. Un reporte nuevo es otra entrada en `children` y otra ruta hija. */
const REPORTES: PanelModule = {
  path: 'reportes',
  label: 'Reportes',
  children: [
    { path: 'reportes/comisiones', label: 'Comisiones' },
    { path: 'reportes/asistencia', label: 'Asistencia' },
  ],
};

/** SUPER_ADMIN ve lo mismo que ADMIN. Un rol desconocido (`SIN_ACCESO`) no ve nada. */
export function modulesFor(rol: PanelRole): PanelModule[] {
  switch (rol) {
    case 'SUPER_ADMIN':
    case 'ADMIN':
      return [CITAS, BLOQUEOS, HORARIOS, ORDENES, USUARIOS, VENDEDORES, REPORTES];
    case 'DOCTOR':
    case 'RECEPCION':
      return [CITAS, BLOQUEOS, HORARIOS];
    case 'GESTOR_ORDENES':
      return [ORDENES];
    default:
      return [];
  }
}

export function canOpen(rol: PanelRole, path: PanelPath): boolean {
  return modulesFor(rol).some(
    (module) => module.path === path || module.children?.some((child) => child.path === path),
  );
}

export function canEditAppointments(rol: PanelRole): boolean {
  return rol === 'SUPER_ADMIN' || rol === 'ADMIN' || rol === 'RECEPCION';
}

/** Crear y quitar bloqueos de agenda y horarios especiales. La doctora solo los ve. */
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
  value: OrderFormValue & { estado?: OrderStatus },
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
      ...(value.estado === 'ENTREGADA' ? { estado: 'ENTREGADA' as const } : {}),
    },
  };
}

export type OrderField = keyof OrderFormValue;

/** Fila de la hoja que aún no se ha enviado. */
export interface OrderSheetRow extends OrderFormValue {
  key: string;
  /** Fecha a medio escribir: el navegador la entrega vacía, pero la fila ya se empezó. */
  fechaIncompleta?: boolean;
  /**
   * Cómo se guarda al finalizar (LISTA si no se dice). ENTREGADA: el paciente ya la recogió, no se le
   * avisa. Elegirlo no cuenta como empezar la fila.
   */
  estado?: OrderStatus;
}

export interface OrderRowIssue {
  key: string;
  /** Número de la fila en la hoja (columna «#»). */
  row: number;
  /** Campos por corregir. */
  fields: OrderField[];
  /** El número ya está en otra fila de la hoja o entre las órdenes registradas. */
  duplicate: 'HOJA' | 'REGISTRADA' | null;
  message: string;
}

export interface OrderSheetContext {
  /** Fecha de hoy en Bogotá (yyyy-MM-dd): la venta no puede ser posterior. */
  today: string;
  /** Números ya guardados que se conocen. */
  registered?: string[];
  /** Número de la primera fila nueva en la hoja. */
  firstRow?: number;
  /**
   * Casillas de los vendedores activos. Vacío o sin dar: no se conocen (sin conexión o sin permiso) y
   * el servidor valida la casilla de las entregadas.
   */
  activeSlots?: string[];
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

const LIST = new Intl.ListFormat('es');

/** Igual que Agendify: «oc-7» y « OC-7 » son la misma orden. */
function orderNumberKey(numero: string): string {
  return numero.trim().toUpperCase();
}

/** Igual que Agendify: la casilla se compara sin distinguir mayúsculas. */
function slotKey(casilla: string): string {
  return casilla.trim().toLocaleLowerCase('es-CO');
}

/** Misma regla que Agendify: celular de Colombia (10 dígitos, empieza por 3) o de 11 a 13 con indicativo. */
export function validOrderPhone(phone: string): boolean {
  const raw = phone.trim().toLowerCase();
  if (raw.includes('lid') || raw.includes('bsuid') || raw.startsWith('rs.')) {
    return false;
  }
  const digits = raw.replace(/\D/g, '');
  return /^3\d{9}$/.test(digits) || (digits.length >= 11 && digits.length <= 13);
}

/**
 * Teléfono sin espacios, puntos, guiones ni paréntesis («316 335-2694» → «3163352694»); conserva el «+»
 * inicial. Así un número pegado dos veces se ve entero en vez de esconderse detrás de los espacios.
 * Si tiene letras (un id de WhatsApp) se deja como está, sin los espacios de los lados.
 */
export function cleanPhone(raw: string): string {
  const trimmed = raw.trim();
  if (/[a-z]/i.test(trimmed)) {
    return trimmed;
  }
  const digits = trimmed.replace(/\D/g, '');
  return trimmed.startsWith('+') && digits ? `+${digits}` : digits;
}

function phoneProblem(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const rule = 'un celular tiene 10 y empieza por 3, o lleva el indicativo del país';
  if (digits.length === 10) {
    return `el teléfono no empieza por 3: ${rule}`;
  }
  return `el teléfono tiene ${digits.length} ${digits.length === 1 ? 'dígito' : 'dígitos'}: ${rule}`;
}

/** «OC-0114» → letras «OC», separador «-», número «0114». */
const ORDER_NUMBER_SHAPE = /^([A-Z]+)([^A-Z0-9]*)(\d+)$/;

/**
 * Si casi todos los números conocidos usan el mismo formato (letras y separador, p. ej. «OC-») y `numero`
 * tiene las mismas letras con otro separador («OC.0114», «OC 0114», «OC0114»), devuelve cómo se vería en
 * ese formato. Es solo una sugerencia: no bloquea Finalizar.
 */
export function orderNumberSuggestion(numero: string, known: string[]): string | null {
  const shape = ORDER_NUMBER_SHAPE.exec(numero.trim().toUpperCase());
  if (!shape) {
    return null;
  }
  const [, letters, separator, digits] = shape;
  const counts = new Map<string, number>();
  let total = 0;
  for (const other of known) {
    const match = ORDER_NUMBER_SHAPE.exec(other.trim().toUpperCase());
    if (match && match[1] === letters) {
      counts.set(match[2], (counts.get(match[2]) ?? 0) + 1);
      total += 1;
    }
  }
  const [common, times] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  // Al menos dos que coincidan y más de la mitad: con una sola orden no hay costumbre que seguir.
  if (times < 2 || times * 2 <= total || common === separator) {
    return null;
  }
  return `${letters}${common}${digits}`;
}

/** ¿La fila tiene algo escrito? */
export function startedRow(row: OrderSheetRow): boolean {
  return !!row.fechaIncompleta || !blankDraft(row);
}

/**
 * Lo que falta corregir en la hoja, fila por fila (las vacías se ignoran). De un número repetido se
 * marca la segunda fila, que es la que sobra.
 */
export function orderSheetIssues(rows: OrderSheetRow[], context: OrderSheetContext): OrderRowIssue[] {
  const saved = new Set((context.registered ?? []).map(orderNumberKey));
  const slots = new Set((context.activeSlots ?? []).map(slotKey));
  const seen = new Set<string>();
  const issues: OrderRowIssue[] = [];
  rows.forEach((row, index) => {
    if (!startedRow(row)) {
      return;
    }
    const numero = orderNumberKey(row.numeroOrden);
    const fields: OrderField[] = [];
    const problems: string[] = [];

    let duplicate: OrderRowIssue['duplicate'] = null;
    if (numero) {
      duplicate = seen.has(numero) ? 'HOJA' : saved.has(numero) ? 'REGISTRADA' : null;
      seen.add(numero);
    }
    if (duplicate) {
      fields.push('numeroOrden');
      problems.push(duplicate === 'HOJA' ? 'ya la escribiste en esta hoja' : 'ya está registrada en las órdenes de hoy');
    }
    const missing = REQUIRED_ORDER_FIELDS.filter(([field]) => !row[field].trim());
    if (missing.length > 0) {
      fields.push(...missing.map(([field]) => field));
      problems.push(`${missing.length === 1 ? 'falta' : 'faltan'} ${LIST.format(missing.map(([, name]) => name))}`);
    }
    if (row.fechaVenta > context.today) {
      fields.push('fechaVenta');
      problems.push('la fecha de venta no puede ser futura');
    }
    if (row.telefono.trim() && !validOrderPhone(row.telefono)) {
      fields.push('telefono');
      problems.push(phoneProblem(row.telefono));
    }
    if (row.precio.trim() && parseCop(row.precio) === null) {
      fields.push('precio');
      problems.push('el precio debe ser un entero en pesos');
    }
    if (row.estado === 'ENTREGADA') {
      // La comisión de una entregada es del vendedor dueño de la casilla: sin ella no se puede guardar.
      const casilla = row.casilla.trim();
      if (!casilla) {
        fields.push('casilla');
        problems.push('falta la casilla para guardarla como entregada');
      } else if (slots.size > 0 && !slots.has(slotKey(casilla))) {
        fields.push('casilla');
        problems.push(`la casilla ${casilla} no es de un vendedor activo`);
      }
    }
    if (fields.length > 0) {
      const number = (context.firstRow ?? 1) + index;
      const name = numero ? `Fila ${number} (orden ${row.numeroOrden.trim()})` : `Fila ${number}`;
      issues.push({ key: row.key, row: number, fields, duplicate, message: `${name}: ${problems.join('; ')}.` });
    }
  });
  return issues;
}

/** El primer problema completo y, de los demás, solo en qué filas están. */
export function orderIssuesSummary(issues: OrderRowIssue[]): string {
  const [first, ...rest] = issues;
  if (!first) {
    return '';
  }
  if (rest.length === 0) {
    return first.message;
  }
  const rows = LIST.format(rest.map((issue) => String(issue.row)));
  return `${first.message} También revisa ${rest.length === 1 ? 'la fila' : 'las filas'} ${rows}.`;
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
