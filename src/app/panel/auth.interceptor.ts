import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { SessionStore } from './session.store';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const token = session.token();
  const isPublic = request.url.includes('/api/v1/public/') || request.url.includes('/api/v1/auth/login');
  const outgoing = token && !isPublic ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : request;

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !isPublic &&
        request.url.includes('/api/v1/')
      ) {
        session.clear();
        void router.navigateByUrl('/panel/login');
      }
      return throwError(() => error);
    }),
  );
};

/** Textos en español para los `code` de error de Agendify (docs/PANEL-API-CONTRACT.md). */
const ERROR_MESSAGES: Record<string, string> = {
  MISSING_CREDENTIALS: 'Escribe tu usuario y tu contraseña.',
  INVALID_CREDENTIALS: 'Revisa el usuario y la contraseña.',
  SESSION_INVALID: 'Tu sesión no es válida. Ingresa de nuevo.',
  FORBIDDEN: 'No tienes permiso para esta acción.',
  RATE_LIMITED: 'Demasiados intentos seguidos.',
  INVALID_RANGE: 'Revisa las fechas: la inicial no puede ser posterior a la final.',
  RANGE_TOO_LARGE: 'Consulta como máximo 31 días a la vez.',
  QUERY_TOO_SHORT: 'Escribe al menos 3 letras o números para buscar.',
  SLOT_TAKEN: 'Esa hora ya está ocupada en este consultorio. Recarga la agenda.',
  SLOT_UNAVAILABLE: 'Esa hora no se puede agendar (almuerzo, domingo, festivo, bloqueada o fuera de horario).',
  NOT_ADDITIONAL: 'Esa hora ya es del horario de ese día. Recarga la agenda y agéndala en su fila.',
  INVALID_ADDITIONAL_TIME: 'Los adicionales van de 06:00 a 20:40, cada 20 minutos.',
  PAST_DATE: 'No se pueden agendar citas en fechas pasadas.',
  DUPLICATE_PATIENT_DAY: 'Esa cédula ya tiene una cita ese día.',
  INVALID_PATIENT_NAME: 'Revisa el nombre: solo letras y espacios, máximo 40 caracteres.',
  INVALID_DOCUMENT_NUMBER: 'La cédula debe tener entre 6 y 10 dígitos.',
  INVALID_PHONE: 'Revisa el teléfono.',
  INVALID_TIME: 'La hora no es válida.',
  INVALID_ATTENDANCE: 'La asistencia elegida no es válida.',
  NOTES_TOO_LONG: 'La observación admite máximo 500 caracteres.',
  APPOINTMENT_NOT_FOUND: 'Esa cita ya no existe. Recarga la agenda.',
  DUPLICATE_ORDER_NUMBER: 'Ese número de orden ya está registrado o está repetido en la hoja.',
  EMPTY_BATCH: 'Agrega al menos una orden del día.',
  BATCH_TOO_LARGE: 'Envía como máximo 200 órdenes a la vez.',
  INVALID_ORDER_NUMBER: 'Falta el número de orden o es demasiado largo (máximo 40 caracteres).',
  INVALID_LABORATORY: 'Falta el laboratorio o es demasiado largo.',
  INVALID_LENS_TYPE: 'Falta el tipo de lente o es demasiado largo.',
  INVALID_SALE_DATE: 'Falta la fecha de venta o es una fecha futura.',
  INVALID_AMOUNT: 'El precio debe ser un valor entero en pesos.',
  INVALID_STORAGE_SLOT: 'Revisa la casilla: es obligatoria para el vendedor y admite máximo 20 caracteres.',
  SLOT_REQUIRED: 'Falta la casilla del vendedor para marcar la orden como entregada. Elige el vendedor que hizo la venta.',
  UNKNOWN_SLOT: 'Esa casilla no es de ningún vendedor activo. Elige el vendedor que hizo la venta.',
  ORDER_LOCKED: 'La orden ya se entregó: su casilla no se puede cambiar.',
  SELLER_SLOT_TAKEN: 'Esa casilla ya es de otro vendedor activo.',
  INVALID_SELLER_NAME: 'Escribe el nombre del vendedor (máximo 120 caracteres).',
  SELLER_NOT_FOUND: 'Ese vendedor ya no existe. Recarga la lista.',
  INVALID_RATE: 'El porcentaje debe ser mayor que 0 y máximo 100, con hasta dos decimales.',
  FIELD_NOT_EDITABLE: 'Ese dato de la orden no se puede cambiar.',
  INVALID_STATUS: 'El estado elegido no es válido.',
  INVALID_STATUS_TRANSITION: 'Una orden entregada no puede volver a «Lista».',
  ORDER_NOT_FOUND: 'Esa orden ya no existe. Recarga la hoja.',
  CONFLICT: 'Otro usuario cambió este dato. Recarga e inténtalo de nuevo.',
  USERNAME_TAKEN: 'Ese usuario ya existe. Elige otro.',
  INVALID_USERNAME: 'El usuario debe tener de 3 a 60 caracteres: letras minúsculas, números, punto, guion o guion bajo.',
  INVALID_PASSWORD: 'La contraseña debe tener de 8 a 72 caracteres.',
  INVALID_NAME: 'Escribe el nombre (máximo 120 caracteres).',
  OFFICE_REQUIRED: 'Elige el consultorio de la doctora.',
  CANNOT_CHANGE_OWN_ACCESS: 'No puedes cambiar tu propio rol ni desactivarte.',
  LAST_SUPER_ADMIN: 'Debe quedar al menos un usuario de super administración activo.',
  INVALID_CURRENT_PASSWORD: 'La contraseña actual no es correcta.',
  USER_NOT_FOUND: 'Ese usuario ya no existe o no lo puedes gestionar. Recarga la lista.',
  BLOCK_RANGE_TOO_LARGE: 'Bloquea como máximo 92 días a la vez.',
  INVALID_BLOCK_TIME: 'Revisa el horario: la hora de inicio debe ser anterior a la final, en punto, :20 o :40.',
  NOTHING_TO_BLOCK: 'No hay nada que bloquear: el rango solo tiene domingos o ese horario está fuera de la atención.',
  REASON_TOO_LONG: 'El motivo admite máximo 200 caracteres.',
  SCHEDULE_BLOCK_CONFLICT: 'Hay citas agendadas en ese horario. Muévelas o cancélalas antes de bloquear.',
  SCHEDULE_BLOCK_NOT_FOUND: 'Ese bloqueo ya no existe. Recarga la lista.',
  EXCEPTION_RANGE_TOO_LARGE: 'Cambia como máximo 92 días a la vez.',
  INVALID_SCHEDULE_TIME: 'Revisa el horario: la entrada debe ser anterior a la salida, en punto, :20 o :40.',
  INVALID_LUNCH_TIME: 'Revisa el almuerzo: debe quedar dentro del horario, en punto, :20 o :40.',
  CLINIC_CLOSED: 'Esas fechas son domingo o festivo: no se atiende.',
  SCHEDULE_EXCEPTION_CONFLICT: 'Hay citas que quedarían por fuera del horario. Muévelas o cancélalas primero.',
  SCHEDULE_EXCEPTION_NOT_FOUND: 'Ese horario ya no existe. Recarga la lista.',
};

const ORDER_ERRORS = new Set([
  'DUPLICATE_ORDER_NUMBER',
  'INVALID_ORDER_NUMBER',
  'INVALID_LABORATORY',
  'INVALID_LENS_TYPE',
  'INVALID_PATIENT_NAME',
  'INVALID_SALE_DATE',
  'INVALID_PHONE',
  'INVALID_AMOUNT',
  'INVALID_STORAGE_SLOT',
  'INVALID_STATUS',
  'SLOT_REQUIRED',
  'UNKNOWN_SLOT',
]);

interface ApiErrorBody {
  code?: unknown;
  details?: { index?: unknown; orderNumber?: unknown };
}

function errorBody(error: HttpErrorResponse): ApiErrorBody | null {
  const body: unknown = error.error;
  return body && typeof body === 'object' ? (body as ApiErrorBody) : null;
}

/** Código de error de Agendify (`SLOT_TAKEN`, `INVALID_PHONE`…) o null. */
export function apiErrorCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) {
    return null;
  }
  const code = errorBody(error)?.code;
  return typeof code === 'string' ? code : null;
}

/**
 * Sin servidor del panel: sin red, o un 404/5xx que no viene de Agendify (sin `code`), como el
 * proxy de desarrollo con el backend apagado. Solo entonces el panel pasa a modo de ejemplo.
 */
export function serverUnavailable(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) {
    return true;
  }
  if (error.status === 0) {
    return true;
  }
  return (error.status === 404 || error.status >= 500) && apiErrorCode(error) === null;
}

/**
 * Mensaje en español para el usuario. El `message` de Agendify viene en inglés y no se muestra:
 * se traduce por `code`. En errores de órdenes por lote dice cuál orden falló.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 0) {
    return 'No hay conexión con el servidor. Inténtalo de nuevo.';
  }
  const code = apiErrorCode(error);
  const known = code ? ERROR_MESSAGES[code] : undefined;
  if (code === 'RATE_LIMITED') {
    const seconds = Number(error.headers?.get('Retry-After'));
    return Number.isFinite(seconds) && seconds > 0
      ? `${known} Espera ${Math.ceil(seconds)} segundos e inténtalo de nuevo.`
      : `${known} Espera un momento e inténtalo de nuevo.`;
  }
  if (known) {
    return code && ORDER_ERRORS.has(code) ? withOrderReference(known, errorBody(error)?.details) : known;
  }
  if (error.status === 401) {
    return ERROR_MESSAGES['SESSION_INVALID']!;
  }
  if (error.status === 403) {
    return ERROR_MESSAGES['FORBIDDEN']!;
  }
  return fallback;
}

function withOrderReference(message: string, details: ApiErrorBody['details']): string {
  const orderNumber = typeof details?.orderNumber === 'string' ? details.orderNumber.trim() : '';
  if (orderNumber) {
    return `Orden ${orderNumber}: ${message}`;
  }
  const index = typeof details?.index === 'number' ? details.index : null;
  return index === null ? message : `Orden ${index + 1} de la hoja: ${message}`;
}
