/**
 * `SIN_ACCESO`: el servidor mandó un rol que el panel no conoce. La sesión sigue, pero sin módulos.
 */
export type PanelRole = 'SUPER_ADMIN' | 'ADMIN' | 'DOCTOR' | 'GESTOR_ORDENES' | 'RECEPCION' | 'SIN_ACCESO';

/** Roles que se pueden asignar a un usuario del personal. */
export type StaffRole = Exclude<PanelRole, 'SIN_ACCESO'>;

export type Consultorio = 'A' | 'B';

export type Asistencia = 'CONFIRMO' | 'LLEGO' | 'ASISTIO' | 'NO_ASISTIO' | 'CANCELO';

export type AppointmentOrigin = 'BOT' | 'SHEET' | 'MANUAL';

export type OrderStatus = 'LISTA' | 'ENTREGADA';

export interface PanelUser {
  id: string;
  nombre: string;
  rol: PanelRole;
  consultorio?: Consultorio;
}

export interface PanelSession {
  token: string;
  usuario: PanelUser;
}

export interface LoginResponse {
  token: string;
  usuario: PanelUser;
}

export interface Appointment {
  id: string;
  fecha: string;
  hora: string;
  consultorio: Consultorio;
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: Asistencia | null;
  origen?: AppointmentOrigin;
  /** Se atiende por fuera del horario a propósito (antes, después o en el almuerzo). */
  adicional?: boolean;
}

export interface CreateAppointmentRequest {
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: Asistencia | null;
  fecha: string;
  hora: string;
  consultorio: Consultorio;
  adicional?: boolean;
}

export interface UpdateAppointmentRequest {
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: Asistencia | null;
}

export interface AppointmentQuery {
  from: string;
  to: string;
  consultorio?: Consultorio;
}

/** Paciente buscado por cédula. Sin registro, o sin celular guardado, el dato llega vacío. */
export interface PatientLookup {
  encontrado: boolean;
  nombre: string;
  telefono: string;
}

export interface LabOrder {
  id: string;
  numeroOrden: string;
  laboratorio: string;
  fechaVenta: string;
  fechaLlegada: string;
  nombrePaciente: string;
  telefono: string;
  tipoLente: string;
  /** null: se registró sin costo. */
  costo: number | null;
  precio: number;
  /** null mientras no se conozca el costo. */
  utilidad: number | null;
  casilla: string;
  estado: OrderStatus;
  /** Momento de la entrega (ISO, UTC). Solo en órdenes entregadas. */
  entregadaEn?: string | null;
}

export interface CreateOrderRequest {
  numeroOrden: string;
  laboratorio: string;
  fechaVenta: string;
  nombrePaciente: string;
  telefono: string;
  tipoLente: string;
  /** Opcional: null si no se escribió. */
  costo: number | null;
  precio: number;
  casilla: string;
  /** ENTREGADA: el paciente ya la recogió; se guarda entregada y sin aviso. Sin estado = LISTA. */
  estado?: OrderStatus;
}

export interface UpdateOrderRequest {
  casilla?: string;
  estado?: OrderStatus;
}

/** Las órdenes siempre se piden por rango de fechas de llegada (máximo 31 días). */
export interface OrderQuery {
  from: string;
  to?: string;
  q?: string;
  estado?: OrderStatus;
}

/**
 * Búsqueda en todas las órdenes, sin fechas: necesita `q` (mínimo 3 letras o números) o `estado`.
 * El servidor devuelve como máximo 50.
 */
export interface OrderSearch {
  q?: string;
  estado?: OrderStatus;
  /** RECIENTES: la llegada más nueva primero. ANTIGUAS: la más vieja primero (pendientes). */
  orden: 'RECIENTES' | 'ANTIGUAS';
}

/** Contadores del encabezado de «Órdenes». */
export interface OrdersSummary {
  /** Órdenes listas sin entregar, de cualquier día. */
  pendientes: number;
  /** Pendientes que llegaron hace `diasVencida` días o más. */
  vencidas: number;
  diasVencida: number;
  /** Llegada más antigua entre las pendientes; null si no hay. */
  masAntigua: string | null;
}

/**
 * Cuándo salen los WhatsApp de las órdenes recién guardadas. ENVIANDO: ya. PROGRAMADOS: en `en`
 * (hora de Bogotá, «2026-12-07T08:00:00»), porque es domingo, festivo o fuera de horario.
 * APAGADOS: el servidor no envía avisos. NINGUNO: todas se guardaron entregadas, no hay a quién avisar.
 * DESCONOCIDO: el servidor no lo dijo.
 */
export interface OrderNotices {
  estado: 'ENVIANDO' | 'PROGRAMADOS' | 'APAGADOS' | 'NINGUNO' | 'DESCONOCIDO';
  en: string | null;
}

export interface ArrivalsResult {
  recibidas: number;
  /** Cuántas de las recibidas se guardaron ya entregadas (sin aviso). */
  entregadas: number;
  avisos: OrderNotices;
}

export interface PublicOrderStatus {
  estado?: OrderStatus | null;
  mensaje?: string;
}

/** Usuario del personal en el módulo «Usuarios». */
export interface StaffUser {
  id: string;
  usuario: string;
  nombre: string;
  rol: PanelRole;
  consultorio?: Consultorio;
  activo: boolean;
}

export interface CreateStaffUserRequest {
  usuario: string;
  contrasena: string;
  nombre: string;
  rol: StaffRole;
  consultorio?: Consultorio;
}

/** Campos omitidos no cambian. El usuario (username) nunca cambia. */
export interface UpdateStaffUserRequest {
  nombre?: string;
  rol?: StaffRole;
  consultorio?: Consultorio;
  activo?: boolean;
}

export interface ChangeOwnPasswordRequest {
  actual: string;
  nueva: string;
}

/**
 * Bloqueo de agenda: día completo (`horaInicio`/`horaFin` null) o franja [horaInicio, horaFin).
 * `consultorio` null = ambos consultorios.
 */
export interface ScheduleBlock {
  id: string;
  fecha: string;
  horaInicio: string | null;
  horaFin: string | null;
  consultorio: Consultorio | null;
  diaCompleto: boolean;
  motivo: string;
  creadoPor: string | null;
}

export interface CreateScheduleBlockRequest {
  fecha: string;
  /** Último día del rango, incluido. Sin él se bloquea solo `fecha`. */
  fechaFin?: string;
  horaInicio?: string;
  horaFin?: string;
  consultorio: Consultorio | null;
  motivo: string;
}

/** Horario especial de un consultorio en una fecha: reemplaza el normal ese día. Sin almuerzo: ambos null. */
export interface ScheduleException {
  id: string;
  fecha: string;
  consultorio: Consultorio;
  entrada: string;
  /** No se incluye: la última cita empieza 20 minutos antes. */
  salida: string;
  almuerzoInicio: string | null;
  almuerzoFin: string | null;
  motivo: string;
  guardadoPor: string | null;
}

export interface SaveScheduleExceptionRequest {
  /** null = ambos consultorios. */
  consultorio: Consultorio | null;
  fecha: string;
  /** Último día del rango, incluido. */
  fechaFin?: string;
  entrada: string;
  salida: string;
  almuerzoInicio: string | null;
  almuerzoFin: string | null;
  motivo: string;
}

/** Cita que impide crear un bloqueo o cambiar un horario (409 con `details.conflicts`). */
export interface BlockConflict {
  fecha: string;
  hora: string;
  consultorio: Consultorio;
  nombre: string;
}

/** Vendedor: su casilla dice de quién es la comisión de una orden entregada. */
export interface Seller {
  id: string;
  nombre: string;
  casilla: string;
  activo: boolean;
}

export interface CreateSellerRequest {
  nombre: string;
  casilla: string;
}

/** Campos omitidos no cambian. */
export interface UpdateSellerRequest {
  nombre?: string;
  casilla?: string;
  activo?: boolean;
}

export interface CommissionItem {
  ordenId: string;
  numeroOrden: string;
  nombrePaciente: string;
  tipoLente: string;
  casilla: string;
  precio: number;
  /** ISO, UTC. */
  entregadaEn: string;
  comision: number;
}

/** Fila de un vendedor. En «sin asignar», `vendedorId`, `nombre` y `casilla` son null. */
export interface SellerCommission {
  vendedorId: string | null;
  nombre: string | null;
  casilla: string | null;
  ordenes: number;
  ventas: number;
  comision: number;
  items: CommissionItem[];
}

/** Comisión semanal: semana de pago de sábado a viernes, por fecha de entrega. */
export interface CommissionReport {
  semanaInicio: string;
  semanaFin: string;
  porcentaje: number;
  totales: { ordenes: number; ventas: number; comision: number };
  vendedores: SellerCommission[];
  sinAsignar: SellerCommission | null;
}

export type AttendancePeriod = 'DIA' | 'SEMANA' | 'MES' | 'ANIO';

/** `consultorioA`, `consultorioB`, `adicionales` y `whatsapp` son parte de `asistieron`; los demás no. */
export interface AttendanceTotals {
  asistieron: number;
  consultorioA: number;
  consultorioB: number;
  adicionales: number;
  /** Pidieron la cita por el bot. */
  whatsapp: number;
  noAsistieron: number;
  cancelaron: number;
  /** Ya pasó su hora y nadie marcó si el paciente asistió. */
  sinCerrar: number;
}

export interface AttendanceVisit {
  id: string;
  hora: string;
  consultorio: Consultorio;
  nombre: string;
  cedula: string;
  adicional: boolean;
}

/** Pacientes que asistieron en un período. */
export interface AttendanceReport {
  desde: string;
  hasta: string;
  totales: AttendanceTotals;
  /** Período anterior (hasta la misma fecha si el actual sigue en curso); null en el día. */
  anterior: { desde: string; asistieron: number } | null;
  /** Un renglón por día (semana, mes) o por mes (año); vacío en el día. */
  renglones: { desde: string; totales: AttendanceTotals }[];
  /** Pacientes que asistieron según la hora de su cita; vacío en el día. */
  horas: { hora: number; asistieron: number }[];
  /** Solo en el día. */
  pacientes: AttendanceVisit[];
  /** Solo en el día. */
  sinCerrar: AttendanceVisit[];
}

export type PanelPath =
  | 'citas'
  | 'bloqueos'
  | 'horarios'
  | 'ordenes'
  | 'usuarios'
  | 'vendedores'
  | 'reportes'
  | 'reportes/comisiones'
  | 'reportes/asistencia';

export interface PanelModule {
  path: PanelPath;
  label: string;
  /** Sub-páginas del módulo (las pestañas de Reportes). */
  children?: PanelModule[];
}
