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

export interface LabOrder {
  id: string;
  numeroOrden: string;
  laboratorio: string;
  fechaVenta: string;
  fechaLlegada: string;
  nombrePaciente: string;
  telefono: string;
  tipoLente: string;
  costo: number;
  precio: number;
  utilidad: number;
  casilla: string;
  estado: OrderStatus;
}

export interface CreateOrderRequest {
  numeroOrden: string;
  laboratorio: string;
  fechaVenta: string;
  nombrePaciente: string;
  telefono: string;
  tipoLente: string;
  costo: number;
  precio: number;
  casilla: string;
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

export type PanelPath = 'citas' | 'ordenes' | 'usuarios';

export interface PanelModule {
  path: PanelPath;
  label: string;
}
