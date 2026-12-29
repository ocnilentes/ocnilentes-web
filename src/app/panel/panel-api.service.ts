import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Appointment,
  AppointmentQuery,
  ArrivalsResult,
  ChangeOwnPasswordRequest,
  CommissionReport,
  CreateAppointmentRequest,
  CreateSellerRequest,
  CreateStaffUserRequest,
  CreateOrderRequest,
  CreateScheduleBlockRequest,
  LabOrder,
  LoginResponse,
  OrderQuery,
  OrderSearch,
  OrdersSummary,
  PanelUser,
  PatientLookup,
  PublicOrderStatus,
  SaveScheduleExceptionRequest,
  AttendancePeriod,
  AttendanceReport,
  ScheduleBlock,
  ScheduleException,
  Seller,
  StaffUser,
  UpdateAppointmentRequest,
  UpdateOrderRequest,
  UpdateSellerRequest,
  UpdateStaffUserRequest,
} from './panel.models';
import {
  WireAppointment,
  WireAttendanceReport,
  WireCommissionReport,
  WireLoginResponse,
  WireOrder,
  WireOrdersSummary,
  WirePatientLookup,
  WirePublicOrder,
  WireScheduleBlock,
  WireScheduleException,
  WireSeller,
  WireStaffUser,
  WireUser,
  appointmentCreateToWire,
  appointmentFromWire,
  appointmentUpdateToWire,
  attendancePeriodToWire,
  attendanceReportFromWire,
  commissionReportFromWire,
  newOrderToWire,
  orderFromWire,
  orderStatusToWire,
  orderUpdateToWire,
  ordersSummaryFromWire,
  ownPasswordToWire,
  patientLookupFromWire,
  publicOrderFromWire,
  scheduleBlockCreateToWire,
  scheduleBlockFromWire,
  scheduleExceptionFromWire,
  scheduleExceptionToWire,
  sellerCreateToWire,
  sellerFromWire,
  sellerUpdateToWire,
  staffUserCreateToWire,
  staffUserFromWire,
  staffUserUpdateToWire,
  userFromWire,
} from './panel-wire';

const NOTICE_STATUS: Record<string, ArrivalsResult['avisos']['estado']> = {
  SENDING: 'ENVIANDO',
  SCHEDULED: 'PROGRAMADOS',
  DISABLED: 'APAGADOS',
  NONE: 'NINGUNO',
};

/** Cliente del panel. Habla el contrato en inglés de Agendify y entrega modelos en español. */
@Injectable({ providedIn: 'root' })
export class PanelApi {
  private readonly http = inject(HttpClient);
  /** `/api/v1` en local (proxy); URL de Railway en el build de GitHub Pages. */
  private readonly base = environment.apiBase;

  login(usuario: string, contrasena: string): Observable<LoginResponse> {
    return this.http
      .post<WireLoginResponse>(`${this.base}/auth/login`, { username: usuario, password: contrasena })
      .pipe(map((body) => ({ token: body.token, usuario: userFromWire(body.user) })));
  }

  me(): Observable<PanelUser> {
    return this.http.get<WireUser>(`${this.base}/auth/me`).pipe(map(userFromWire));
  }

  /** Cualquier usuario cambia su propia contraseña. */
  changeOwnPassword(change: ChangeOwnPasswordRequest): Observable<void> {
    return this.http.post<void>(`${this.base}/auth/password`, ownPasswordToWire(change));
  }

  users(): Observable<StaffUser[]> {
    return this.http
      .get<WireStaffUser[]>(`${this.base}/panel/users`)
      .pipe(map((users) => users.map(staffUserFromWire)));
  }

  createUser(payload: CreateStaffUserRequest): Observable<StaffUser> {
    return this.http
      .post<WireStaffUser>(`${this.base}/panel/users`, staffUserCreateToWire(payload))
      .pipe(map(staffUserFromWire));
  }

  updateUser(id: string, changes: UpdateStaffUserRequest): Observable<StaffUser> {
    return this.http
      .patch<WireStaffUser>(`${this.base}/panel/users/${encodeURIComponent(id)}`, staffUserUpdateToWire(changes))
      .pipe(map(staffUserFromWire));
  }

  /** Un administrador le pone una contraseña nueva a otro usuario. */
  resetUserPassword(id: string, contrasena: string): Observable<void> {
    return this.http.post<void>(`${this.base}/panel/users/${encodeURIComponent(id)}/password`, {
      password: contrasena,
    });
  }

  /** Bloqueos de agenda entre dos fechas (incluidas). A la doctora el servidor solo le da los de su consultorio. */
  scheduleBlocks(from: string, to: string): Observable<ScheduleBlock[]> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http
      .get<WireScheduleBlock[]>(`${this.base}/panel/schedule-blocks`, { params })
      .pipe(map((blocks) => blocks.map(scheduleBlockFromWire)));
  }

  /** Un bloqueo por día del rango (sin domingos). */
  createScheduleBlock(payload: CreateScheduleBlockRequest): Observable<ScheduleBlock[]> {
    return this.http
      .post<WireScheduleBlock[]>(`${this.base}/panel/schedule-blocks`, scheduleBlockCreateToWire(payload))
      .pipe(map((blocks) => blocks.map(scheduleBlockFromWire)));
  }

  deleteScheduleBlock(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/panel/schedule-blocks/${encodeURIComponent(id)}`);
  }

  /** Horarios especiales entre dos fechas (incluidas). A la doctora el servidor solo le da los suyos. */
  scheduleExceptions(from: string, to: string): Observable<ScheduleException[]> {
    const params = new HttpParams().set('from', from).set('to', to);
    return this.http
      .get<WireScheduleException[]>(`${this.base}/panel/schedule-exceptions`, { params })
      .pipe(map((exceptions) => exceptions.map(scheduleExceptionFromWire)));
  }

  /** Crea o reemplaza el horario especial de cada día del rango (sin domingos ni festivos). */
  saveScheduleException(payload: SaveScheduleExceptionRequest): Observable<ScheduleException[]> {
    return this.http
      .post<WireScheduleException[]>(`${this.base}/panel/schedule-exceptions`, scheduleExceptionToWire(payload))
      .pipe(map((exceptions) => exceptions.map(scheduleExceptionFromWire)));
  }

  deleteScheduleException(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/panel/schedule-exceptions/${encodeURIComponent(id)}`);
  }

  createAppointment(payload: CreateAppointmentRequest): Observable<Appointment> {
    return this.http
      .post<WireAppointment>(`${this.base}/panel/appointments`, appointmentCreateToWire(payload))
      .pipe(map(appointmentFromWire));
  }

  updateAppointment(id: string, payload: UpdateAppointmentRequest): Observable<Appointment> {
    return this.http
      .patch<WireAppointment>(`${this.base}/panel/appointments/${encodeURIComponent(id)}`, appointmentUpdateToWire(payload))
      .pipe(map(appointmentFromWire));
  }

  deleteAppointment(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/panel/appointments/${encodeURIComponent(id)}`);
  }

  appointments(query: AppointmentQuery): Observable<Appointment[]> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    if (query.consultorio) {
      params = params.set('office', query.consultorio);
    }
    return this.http
      .get<WireAppointment[]>(`${this.base}/panel/appointments`, { params })
      .pipe(map((citas) => citas.map(appointmentFromWire)));
  }

  /** Busca un paciente por cédula. Va por POST para que la cédula no quede en la URL. */
  lookupPatient(cedula: string): Observable<PatientLookup> {
    return this.http
      .post<WirePatientLookup>(`${this.base}/panel/patients/lookup`, { documentNumber: cedula })
      .pipe(map(patientLookupFromWire));
  }

  orders(query: OrderQuery): Observable<LabOrder[]> {
    let params = new HttpParams()
      .set('from', query.from)
      .set('to', query.to ?? query.from)
      .set('dateType', 'ARRIVAL');
    if (query.q?.trim()) {
      params = params.set('q', query.q.trim());
    }
    if (query.estado) {
      params = params.set('status', orderStatusToWire(query.estado));
    }
    return this.http
      .get<WireOrder[]>(`${this.base}/panel/orders`, { params })
      .pipe(map((ordenes) => ordenes.map(orderFromWire)));
  }

  /** En todas las fechas (sin `from`): búsqueda global y lista de pendientes. Máximo 50 resultados. */
  searchOrders(search: OrderSearch): Observable<LabOrder[]> {
    let params = new HttpParams().set('sort', search.orden === 'ANTIGUAS' ? 'ARRIVAL_ASC' : 'ARRIVAL_DESC');
    if (search.q?.trim()) {
      params = params.set('q', search.q.trim());
    }
    if (search.estado) {
      params = params.set('status', orderStatusToWire(search.estado));
    }
    return this.http
      .get<WireOrder[]>(`${this.base}/panel/orders`, { params })
      .pipe(map((ordenes) => ordenes.map(orderFromWire)));
  }

  ordersSummary(): Observable<OrdersSummary> {
    return this.http
      .get<WireOrdersSummary>(`${this.base}/panel/orders/summary`)
      .pipe(map(ordersSummaryFromWire));
  }

  createOrder(payload: CreateOrderRequest): Observable<LabOrder> {
    return this.http.post<WireOrder>(`${this.base}/panel/orders`, newOrderToWire(payload)).pipe(map(orderFromWire));
  }

  /** «Finalizar» de la hoja del día: todo o nada. */
  arriveOrders(ordenes: CreateOrderRequest[]): Observable<ArrivalsResult> {
    return this.http
      .post<{ received: number; delivered?: number; noticeStatus?: string; noticesAt?: string | null }>(
        `${this.base}/panel/orders/arrivals`,
        { orders: ordenes.map(newOrderToWire) },
      )
      .pipe(
        map((body) => ({
          recibidas: body.received,
          entregadas: body.delivered ?? 0,
          avisos: {
            estado: NOTICE_STATUS[body.noticeStatus ?? ''] ?? 'DESCONOCIDO',
            en: body.noticesAt ?? null,
          },
        })),
      );
  }

  updateOrder(id: string, payload: UpdateOrderRequest): Observable<LabOrder> {
    return this.http
      .patch<WireOrder>(`${this.base}/panel/orders/${encodeURIComponent(id)}`, orderUpdateToWire(payload))
      .pipe(map(orderFromWire));
  }

  /** Vendedores activos e inactivos, por nombre. */
  sellers(): Observable<Seller[]> {
    return this.http
      .get<WireSeller[]>(`${this.base}/panel/sellers`)
      .pipe(map((sellers) => sellers.map(sellerFromWire)));
  }

  createSeller(payload: CreateSellerRequest): Observable<Seller> {
    return this.http
      .post<WireSeller>(`${this.base}/panel/sellers`, sellerCreateToWire(payload))
      .pipe(map(sellerFromWire));
  }

  updateSeller(id: string, changes: UpdateSellerRequest): Observable<Seller> {
    return this.http
      .patch<WireSeller>(`${this.base}/panel/sellers/${encodeURIComponent(id)}`, sellerUpdateToWire(changes))
      .pipe(map(sellerFromWire));
  }

  /**
   * Comisión de la semana de pago (sábado a viernes) que contiene `semana`. Sin `porcentaje`, el
   * servidor usa el de siempre (3 %).
   */
  commissionReport(semana: string, porcentaje?: number): Observable<CommissionReport> {
    let params = new HttpParams().set('weekOf', semana);
    if (porcentaje !== undefined) {
      params = params.set('rate', String(porcentaje));
    }
    return this.http
      .get<WireCommissionReport>(`${this.base}/panel/reports/commissions`, { params })
      .pipe(map(commissionReportFromWire));
  }

  /** Pacientes que asistieron en el día, semana, mes o año que contiene `fecha`. */
  attendanceReport(periodo: AttendancePeriod, fecha: string): Observable<AttendanceReport> {
    const params = new HttpParams().set('period', attendancePeriodToWire(periodo)).set('date', fecha);
    return this.http
      .get<WireAttendanceReport>(`${this.base}/panel/reports/attendance`, { params })
      .pipe(map(attendanceReportFromWire));
  }

  publicOrder(numeroOrden: string): Observable<PublicOrderStatus> {
    return this.http
      .get<WirePublicOrder>(`${this.base}/public/orders/${encodeURIComponent(numeroOrden)}`)
      .pipe(map(publicOrderFromWire));
  }
}
