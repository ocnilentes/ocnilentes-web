import { HttpErrorResponse } from '@angular/common/http';
/**
 * Contrato en inglés de Agendify (Agendify/docs/PANEL-API-CONTRACT.md) y su traducción a los
 * modelos en español del front. Solo este archivo y PanelApi conocen los nombres del servidor.
 */
import {
  Appointment,
  AppointmentOrigin,
  Asistencia,
  BlockConflict,
  ChangeOwnPasswordRequest,
  CommissionReport,
  CreateSellerRequest,
  Seller,
  SellerCommission,
  UpdateSellerRequest,
  Consultorio,
  CreateStaffUserRequest,
  CreateAppointmentRequest,
  CreateOrderRequest,
  CreateScheduleBlockRequest,
  LabOrder,
  OrderStatus,
  OrdersSummary,
  PanelRole,
  PanelUser,
  PatientLookup,
  PublicOrderStatus,
  SaveScheduleExceptionRequest,
  AttendancePeriod,
  AttendanceReport,
  AttendanceTotals,
  AttendanceVisit,
  ScheduleBlock,
  ScheduleException,
  StaffRole,
  StaffUser,
  UpdateAppointmentRequest,
  UpdateOrderRequest,
  UpdateStaffUserRequest,
} from './panel.models';

export type WireRole = 'SUPER_ADMIN' | 'ADMIN' | 'DOCTOR' | 'RECEPTIONIST' | 'ORDER_MANAGER';
export type WireOrderStatus = 'READY' | 'DELIVERED';

export interface WireUser {
  id: string;
  name: string;
  /** Puede llegar un rol que el panel aún no conoce: se trata como sin acceso. */
  role: WireRole | string;
  office?: Consultorio | null;
}

/** Usuario de `/panel/users`. */
export interface WireStaffUser extends WireUser {
  username: string;
  active: boolean;
}

export interface WireNewStaffUser {
  username: string;
  password: string;
  name: string;
  role: WireRole;
  office: Consultorio | null;
}

export interface WireStaffUserChanges {
  name?: string;
  role?: WireRole;
  office?: Consultorio;
  active?: boolean;
}

export interface WireLoginResponse {
  token: string;
  user: WireUser;
}

export interface WireAppointment {
  id: string;
  date: string;
  time: string;
  office: Consultorio;
  patientName: string;
  documentNumber: string;
  phone: string;
  notes: string | null;
  attendance: Asistencia | null;
  origin?: AppointmentOrigin;
  additional?: boolean;
}

/** Respuesta de `/panel/patients/lookup`. */
export interface WirePatientLookup {
  found: boolean;
  patientName: string | null;
  phone: string | null;
}

export interface WireOrder {
  id: string;
  orderNumber: string;
  laboratory: string;
  saleDate: string;
  arrivalDate: string;
  patientName: string;
  phone: string;
  lensType: string;
  /** Ausentes si la orden se registró sin costo. */
  cost?: number | null;
  price: number;
  profit?: number | null;
  storageSlot?: string | null;
  status: WireOrderStatus;
  deliveredAt?: string;
}

export interface WireOrdersSummary {
  pending: number;
  overdue: number;
  overdueDays: number;
  oldestPendingArrival: string | null;
}

export interface WireNewOrder {
  orderNumber: string;
  laboratory: string;
  saleDate: string;
  patientName: string;
  phone: string;
  lensType: string;
  cost?: number;
  price: number;
  storageSlot: string;
  status?: WireOrderStatus;
}

export interface WireScheduleBlock {
  id: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  office: Consultorio | null;
  fullDay: boolean;
  reason: string | null;
  createdAt?: string;
  createdBy?: string | null;
}

export interface WireNewScheduleBlock {
  date: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  office: Consultorio | null;
  reason: string | null;
}

export interface WireScheduleException {
  id: string;
  date: string;
  office: Consultorio;
  startTime: string;
  endTime: string;
  lunchStart: string | null;
  lunchEnd: string | null;
  reason: string | null;
  updatedAt?: string;
  updatedBy?: string | null;
}

export interface WireNewScheduleException {
  date: string;
  endDate: string | null;
  office: Consultorio | null;
  startTime: string;
  endTime: string;
  lunchStart: string | null;
  lunchEnd: string | null;
  reason: string | null;
}

export interface WirePublicOrder {
  status: WireOrderStatus | null;
  message?: string;
}

const ROLE_FROM_WIRE: Record<WireRole, StaffRole> = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  DOCTOR: 'DOCTOR',
  RECEPTIONIST: 'RECEPCION',
  ORDER_MANAGER: 'GESTOR_ORDENES',
};

const ROLE_TO_WIRE: Record<StaffRole, WireRole> = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  DOCTOR: 'DOCTOR',
  RECEPCION: 'RECEPTIONIST',
  GESTOR_ORDENES: 'ORDER_MANAGER',
};

const STATUS_FROM_WIRE: Record<WireOrderStatus, OrderStatus> = { READY: 'LISTA', DELIVERED: 'ENTREGADA' };
const STATUS_TO_WIRE: Record<OrderStatus, WireOrderStatus> = { LISTA: 'READY', ENTREGADA: 'DELIVERED' };

/** Rol desconocido → `SIN_ACCESO`: la interfaz no se rompe y el usuario queda sin módulos. */
export function roleFromWire(role: unknown): PanelRole {
  return typeof role === 'string' && Object.hasOwn(ROLE_FROM_WIRE, role)
    ? ROLE_FROM_WIRE[role as WireRole]
    : 'SIN_ACCESO';
}

export function roleToWire(rol: StaffRole): WireRole {
  return ROLE_TO_WIRE[rol];
}

export function userFromWire(user: WireUser): PanelUser {
  return {
    id: user.id,
    nombre: user.name,
    rol: roleFromWire(user.role),
    ...(user.office ? { consultorio: user.office } : {}),
  };
}

export function staffUserFromWire(user: WireStaffUser): StaffUser {
  return {
    ...userFromWire(user),
    usuario: user.username,
    activo: user.active !== false,
  };
}

/** El consultorio solo viaja para Doctor; para los demás roles se manda `null`. */
export function staffUserCreateToWire(user: CreateStaffUserRequest): WireNewStaffUser {
  return {
    username: user.usuario,
    password: user.contrasena,
    name: user.nombre,
    role: ROLE_TO_WIRE[user.rol],
    office: user.rol === 'DOCTOR' ? (user.consultorio ?? null) : null,
  };
}

export function staffUserUpdateToWire(changes: UpdateStaffUserRequest): WireStaffUserChanges {
  return {
    ...(changes.nombre !== undefined ? { name: changes.nombre } : {}),
    ...(changes.rol ? { role: ROLE_TO_WIRE[changes.rol] } : {}),
    ...(changes.consultorio ? { office: changes.consultorio } : {}),
    ...(changes.activo !== undefined ? { active: changes.activo } : {}),
  };
}

export function ownPasswordToWire(change: ChangeOwnPasswordRequest): { currentPassword: string; newPassword: string } {
  return { currentPassword: change.actual, newPassword: change.nueva };
}

/** El servidor guarda los celulares colombianos como 57 + 10 dígitos; en pantalla van los 10. */
export function displayPhone(phone: string | null | undefined): string {
  const value = (phone ?? '').trim();
  return /^57\d{10}$/.test(value) ? value.slice(2) : value;
}

export function appointmentFromWire(cita: WireAppointment): Appointment {
  return {
    id: cita.id,
    fecha: cita.date,
    hora: cita.time,
    consultorio: cita.office,
    nombre: cita.patientName ?? '',
    cedula: cita.documentNumber ?? '',
    telefono: displayPhone(cita.phone),
    observacion: cita.notes ?? '',
    asistencia: cita.attendance ?? null,
    ...(cita.origin ? { origen: cita.origin } : {}),
    ...(cita.additional ? { adicional: true } : {}),
  };
}

export function appointmentUpdateToWire(cita: UpdateAppointmentRequest) {
  return {
    patientName: cita.nombre,
    documentNumber: cita.cedula,
    phone: cita.telefono,
    notes: cita.observacion,
    attendance: cita.asistencia,
  };
}

export function appointmentCreateToWire(cita: CreateAppointmentRequest) {
  return {
    date: cita.fecha,
    time: cita.hora,
    office: cita.consultorio,
    ...appointmentUpdateToWire(cita),
    ...(cita.adicional ? { additional: true } : {}),
  };
}

export function patientLookupFromWire(body: WirePatientLookup): PatientLookup {
  return {
    encontrado: body.found,
    nombre: body.patientName ?? '',
    telefono: displayPhone(body.phone),
  };
}

export function orderFromWire(orden: WireOrder): LabOrder {
  return {
    id: orden.id,
    numeroOrden: orden.orderNumber,
    laboratorio: orden.laboratory,
    fechaVenta: orden.saleDate,
    fechaLlegada: orden.arrivalDate,
    nombrePaciente: orden.patientName,
    telefono: displayPhone(orden.phone),
    tipoLente: orden.lensType,
    costo: orden.cost ?? null,
    precio: orden.price,
    utilidad: orden.profit ?? null,
    casilla: orden.storageSlot ?? '',
    estado: STATUS_FROM_WIRE[orden.status],
    entregadaEn: orden.deliveredAt ?? null,
  };
}

export function newOrderToWire(orden: CreateOrderRequest): WireNewOrder {
  return {
    orderNumber: orden.numeroOrden,
    laboratory: orden.laboratorio,
    saleDate: orden.fechaVenta,
    patientName: orden.nombrePaciente,
    phone: orden.telefono,
    lensType: orden.tipoLente,
    ...(orden.costo !== null ? { cost: orden.costo } : {}),
    price: orden.precio,
    storageSlot: orden.casilla,
    // Solo la entregada lleva estado: sin él el servidor la guarda lista y avisa al paciente.
    ...(orden.estado === 'ENTREGADA' ? { status: 'DELIVERED' as const } : {}),
  };
}

export function orderUpdateToWire(cambios: UpdateOrderRequest): { status?: WireOrderStatus; storageSlot?: string } {
  return {
    ...(cambios.estado ? { status: STATUS_TO_WIRE[cambios.estado] } : {}),
    ...(cambios.casilla !== undefined ? { storageSlot: cambios.casilla } : {}),
  };
}

export function orderStatusToWire(estado: OrderStatus): WireOrderStatus {
  return STATUS_TO_WIRE[estado];
}

export function ordersSummaryFromWire(body: WireOrdersSummary): OrdersSummary {
  return {
    pendientes: body.pending,
    vencidas: body.overdue,
    diasVencida: body.overdueDays,
    masAntigua: body.oldestPendingArrival ?? null,
  };
}

export function scheduleBlockFromWire(block: WireScheduleBlock): ScheduleBlock {
  return {
    id: block.id,
    fecha: block.date,
    horaInicio: block.startTime ?? null,
    horaFin: block.endTime ?? null,
    consultorio: block.office ?? null,
    diaCompleto: block.fullDay ?? !block.startTime,
    motivo: block.reason ?? '',
    creadoPor: block.createdBy ?? null,
  };
}

export function scheduleBlockCreateToWire(block: CreateScheduleBlockRequest): WireNewScheduleBlock {
  const franja = !!block.horaInicio && !!block.horaFin;
  return {
    date: block.fecha,
    endDate: block.fechaFin && block.fechaFin !== block.fecha ? block.fechaFin : null,
    startTime: franja ? block.horaInicio! : null,
    endTime: franja ? block.horaFin! : null,
    office: block.consultorio,
    reason: block.motivo.trim() || null,
  };
}

export function scheduleExceptionFromWire(exception: WireScheduleException): ScheduleException {
  return {
    id: exception.id,
    fecha: exception.date,
    consultorio: exception.office,
    entrada: exception.startTime,
    salida: exception.endTime,
    almuerzoInicio: exception.lunchStart ?? null,
    almuerzoFin: exception.lunchEnd ?? null,
    motivo: exception.reason ?? '',
    guardadoPor: exception.updatedBy ?? null,
  };
}

export function scheduleExceptionToWire(exception: SaveScheduleExceptionRequest): WireNewScheduleException {
  return {
    date: exception.fecha,
    endDate: exception.fechaFin ?? null,
    office: exception.consultorio,
    startTime: exception.entrada,
    endTime: exception.salida,
    lunchStart: exception.almuerzoInicio,
    lunchEnd: exception.almuerzoFin,
    reason: exception.motivo.trim() || null,
  };
}

/** Citas que impiden un bloqueo o un cambio de horario: `details.conflicts` del 409. */
export function blockConflictsFromError(error: unknown): BlockConflict[] {
  if (!(error instanceof HttpErrorResponse)) {
    return [];
  }
  const conflicts: unknown = (error.error as { details?: { conflicts?: unknown } } | null)?.details?.conflicts;
  if (!Array.isArray(conflicts)) {
    return [];
  }
  return conflicts
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      fecha: String(item['date'] ?? ''),
      hora: String(item['time'] ?? ''),
      consultorio: item['office'] === 'B' ? 'B' : 'A',
      nombre: String(item['patientName'] ?? ''),
    }));
}

/** El mensaje del servidor viene en inglés: el front pone su propia frase según el estado. */
export function publicOrderFromWire(body: WirePublicOrder): PublicOrderStatus {
  return { estado: body.status ? STATUS_FROM_WIRE[body.status] : null };
}

export interface WireSeller {
  id: string;
  name: string;
  storageSlot: string;
  active: boolean;
}

export function sellerFromWire(seller: WireSeller): Seller {
  return { id: seller.id, nombre: seller.name, casilla: seller.storageSlot, activo: seller.active };
}

export function sellerCreateToWire(seller: CreateSellerRequest): { name: string; storageSlot: string } {
  return { name: seller.nombre, storageSlot: seller.casilla };
}

export function sellerUpdateToWire(changes: UpdateSellerRequest): {
  name?: string;
  storageSlot?: string;
  active?: boolean;
} {
  return {
    ...(changes.nombre !== undefined ? { name: changes.nombre } : {}),
    ...(changes.casilla !== undefined ? { storageSlot: changes.casilla } : {}),
    ...(changes.activo !== undefined ? { active: changes.activo } : {}),
  };
}

export interface WireCommissionItem {
  orderId: string;
  orderNumber: string;
  patientName: string;
  lensType: string;
  storageSlot: string | null;
  price: number;
  deliveredAt: string;
  commission: number;
}

export interface WireSellerCommission {
  sellerId: string | null;
  name: string | null;
  storageSlot: string | null;
  orders: number;
  sales: number;
  commission: number;
  items: WireCommissionItem[];
}

export interface WireAttendanceTotals {
  attended: number;
  officeA: number;
  officeB: number;
  additional: number;
  whatsapp: number;
  absent: number;
  cancelled: number;
  unresolved: number;
}

export interface WireAttendanceVisit {
  id: string;
  time: string;
  office: Consultorio;
  patientName: string;
  documentNumber: string | null;
  additional: boolean;
}

export interface WireAttendanceReport {
  from: string;
  to: string;
  totals: WireAttendanceTotals;
  previous: { from: string; attended: number } | null;
  buckets: { from: string; totals: WireAttendanceTotals }[];
  hours: { hour: number; attended: number }[];
  patients: WireAttendanceVisit[];
  unresolved: WireAttendanceVisit[];
}

const ATTENDANCE_PERIOD_TO_WIRE: Record<AttendancePeriod, string> = {
  DIA: 'DAY',
  SEMANA: 'WEEK',
  MES: 'MONTH',
  ANIO: 'YEAR',
};

export function attendancePeriodToWire(periodo: AttendancePeriod): string {
  return ATTENDANCE_PERIOD_TO_WIRE[periodo];
}

function attendanceTotalsFromWire(totals: WireAttendanceTotals): AttendanceTotals {
  return {
    asistieron: totals.attended,
    consultorioA: totals.officeA,
    consultorioB: totals.officeB,
    adicionales: totals.additional,
    whatsapp: totals.whatsapp,
    noAsistieron: totals.absent,
    cancelaron: totals.cancelled,
    sinCerrar: totals.unresolved,
  };
}

function attendanceVisitFromWire(visit: WireAttendanceVisit): AttendanceVisit {
  return {
    id: visit.id,
    hora: visit.time,
    consultorio: visit.office,
    nombre: visit.patientName,
    cedula: visit.documentNumber ?? '',
    adicional: visit.additional,
  };
}

export function attendanceReportFromWire(report: WireAttendanceReport): AttendanceReport {
  return {
    desde: report.from,
    hasta: report.to,
    totales: attendanceTotalsFromWire(report.totals),
    anterior: report.previous && { desde: report.previous.from, asistieron: report.previous.attended },
    horas: report.hours.map((row) => ({ hora: row.hour, asistieron: row.attended })),
    renglones: report.buckets.map((row) => ({ desde: row.from, totales: attendanceTotalsFromWire(row.totals) })),
    pacientes: report.patients.map(attendanceVisitFromWire),
    sinCerrar: report.unresolved.map(attendanceVisitFromWire),
  };
}

export interface WireCommissionReport {
  weekStart: string;
  weekEnd: string;
  rate: number;
  totals: { orders: number; sales: number; commission: number };
  sellers: WireSellerCommission[];
  unassigned: WireSellerCommission | null;
}

function sellerCommissionFromWire(row: WireSellerCommission): SellerCommission {
  return {
    vendedorId: row.sellerId ?? null,
    nombre: row.name ?? null,
    casilla: row.storageSlot ?? null,
    ordenes: row.orders,
    ventas: row.sales,
    comision: row.commission,
    items: row.items.map((item) => ({
      ordenId: item.orderId,
      numeroOrden: item.orderNumber,
      nombrePaciente: item.patientName,
      tipoLente: item.lensType,
      casilla: item.storageSlot ?? '',
      precio: item.price,
      entregadaEn: item.deliveredAt,
      comision: item.commission,
    })),
  };
}

export function commissionReportFromWire(report: WireCommissionReport): CommissionReport {
  return {
    semanaInicio: report.weekStart,
    semanaFin: report.weekEnd,
    porcentaje: report.rate,
    totales: { ordenes: report.totals.orders, ventas: report.totals.sales, comision: report.totals.commission },
    vendedores: report.sellers.map(sellerCommissionFromWire),
    sinAsignar: report.unassigned ? sellerCommissionFromWire(report.unassigned) : null,
  };
}
