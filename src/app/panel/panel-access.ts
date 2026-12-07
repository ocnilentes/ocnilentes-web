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
  costo: string;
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
    return { error: 'Escribe el precio de venta en pesos, sin decimales.' };
  }
  // El costo es opcional: si se escribe, debe ser un valor válido.
  const costo = value.costo.trim() ? parseCop(value.costo) : null;
  if (value.costo.trim() && costo === null) {
    return { error: 'El costo debe ser un valor entero en pesos, o déjalo vacío.' };
  }

  return {
    payload: {
      numeroOrden,
      laboratorio,
      fechaVenta,
      nombrePaciente,
      telefono,
      tipoLente,
      costo,
      precio,
      casilla,
    },
  };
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

export function draftUtility(costo: string, precio: string): number | null {
  const cost = parseCop(costo);
  const price = parseCop(precio);
  if (cost === null || price === null) {
    return null;
  }
  return price - cost;
}

export function blankDraft(value: OrderFormValue): boolean {
  return [
    value.numeroOrden,
    value.laboratorio,
    value.fechaVenta,
    value.nombrePaciente,
    value.telefono,
    value.tipoLente,
    value.costo,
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
