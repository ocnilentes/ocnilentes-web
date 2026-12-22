/**
 * Horarios especiales por fecha: validación del formulario (igual a la del servidor, que es quien la
 * hace cumplir) y qué horario tiene un consultorio en un día.
 */
import { Consultorio, SaveScheduleExceptionRequest, ScheduleException } from './panel.models';
import { regularHours } from './appointment-schedule';
import { MAX_REASON, SLOT_TIME, daysBetween, timeOptions } from './schedule-blocks';

export const MAX_EXCEPTION_DAYS = 92;

export type ExceptionField = 'fecha' | 'fechaFin' | 'entrada' | 'salida' | 'almuerzoInicio' | 'almuerzoFin' | 'motivo';
export type ExceptionErrors = Partial<Record<ExceptionField, string>>;

export interface ExceptionFormValue {
  consultorio: Consultorio | 'AMBOS';
  fecha: string;
  fechaFin: string;
  entrada: string;
  salida: string;
  conAlmuerzo: boolean;
  almuerzoInicio: string;
  almuerzoFin: string;
  motivo: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** De 06:00 a 21:00: más amplio que el horario normal, para entradas temprano y salidas tarde. */
export function exceptionTimeOptions(): string[] {
  return timeOptions(6, 21);
}

/** Formulario nuevo con el horario normal de ese consultorio y día, para cambiar solo lo necesario. */
export function newExceptionForm(consultorio: Consultorio, fecha: string): ExceptionFormValue {
  return { consultorio, fecha, fechaFin: '', conAlmuerzo: true, motivo: '', ...regularHours(consultorio, fecha) };
}

/**
 * Cambia la fecha. Si las horas siguen siendo las normales del día anterior, pasan a las del nuevo (el
 * consultorio B atiende distinto los sábados); si alguien ya las cambió, se respetan.
 */
export function withDate(form: ExceptionFormValue, fecha: string): ExceptionFormValue {
  // «Ambos» no tiene un horario normal propio: se compara con el del A.
  const office = form.consultorio === 'AMBOS' ? 'A' : form.consultorio;
  const before = regularHours(office, form.fecha);
  const untouched =
    form.entrada === before.entrada &&
    form.salida === before.salida &&
    form.almuerzoInicio === before.almuerzoInicio &&
    form.almuerzoFin === before.almuerzoFin;
  return { ...form, fecha, ...(untouched && ISO_DATE.test(fecha) ? regularHours(office, fecha) : {}) };
}

export function exceptionForm(exception: ScheduleException): ExceptionFormValue {
  return {
    ...newExceptionForm(exception.consultorio, exception.fecha),
    entrada: exception.entrada,
    salida: exception.salida,
    conAlmuerzo: !!exception.almuerzoInicio,
    ...(exception.almuerzoInicio && exception.almuerzoFin
      ? { almuerzoInicio: exception.almuerzoInicio, almuerzoFin: exception.almuerzoFin }
      : {}),
    motivo: exception.motivo,
  };
}

export function exceptionRequest(
  value: ExceptionFormValue,
  today: string,
): { payload: SaveScheduleExceptionRequest } | { errors: ExceptionErrors } {
  const errors: ExceptionErrors = {};
  const { fecha, fechaFin, entrada, salida, almuerzoInicio, almuerzoFin } = value;
  if (!ISO_DATE.test(fecha)) {
    errors.fecha = 'Elige la fecha.';
  } else if (fecha < today) {
    errors.fecha = 'No se puede cambiar el horario de fechas pasadas.';
  } else if (fechaFin) {
    if (!ISO_DATE.test(fechaFin) || fechaFin < fecha) {
      errors.fechaFin = 'La fecha final no puede ser anterior a la inicial.';
    } else if (daysBetween(fecha, fechaFin) + 1 > MAX_EXCEPTION_DAYS) {
      errors.fechaFin = `Cambia como máximo ${MAX_EXCEPTION_DAYS} días a la vez.`;
    }
  }
  if (!SLOT_TIME.test(entrada)) {
    errors.entrada = 'Elige la hora de entrada.';
  }
  if (!SLOT_TIME.test(salida)) {
    errors.salida = 'Elige la hora de salida.';
  } else if (!errors.entrada && salida <= entrada) {
    errors.salida = 'La salida debe ser posterior a la entrada.';
  }
  if (value.conAlmuerzo) {
    if (!SLOT_TIME.test(almuerzoInicio)) {
      errors.almuerzoInicio = 'Elige la hora del almuerzo.';
    } else if (!errors.entrada && almuerzoInicio <= entrada) {
      errors.almuerzoInicio = 'El almuerzo debe empezar después de la entrada.';
    }
    if (!SLOT_TIME.test(almuerzoFin)) {
      errors.almuerzoFin = 'Elige hasta qué hora es el almuerzo.';
    } else if (SLOT_TIME.test(almuerzoInicio) && almuerzoFin <= almuerzoInicio) {
      errors.almuerzoFin = 'Debe ser posterior al inicio del almuerzo.';
    } else if (!errors.salida && almuerzoFin >= salida) {
      errors.almuerzoFin = 'El almuerzo debe terminar antes de la salida. Si no hay, quita el almuerzo.';
    }
  }
  const motivo = value.motivo.trim();
  if (motivo.length > MAX_REASON) {
    errors.motivo = `El motivo admite máximo ${MAX_REASON} caracteres.`;
  }
  if (Object.keys(errors).length > 0) {
    return { errors };
  }
  return {
    payload: {
      consultorio: value.consultorio === 'AMBOS' ? null : value.consultorio,
      fecha,
      ...(fechaFin && fechaFin !== fecha ? { fechaFin } : {}),
      entrada,
      salida,
      almuerzoInicio: value.conAlmuerzo ? almuerzoInicio : null,
      almuerzoFin: value.conAlmuerzo ? almuerzoFin : null,
      motivo,
    },
  };
}

export function exceptionFor(
  exceptions: ScheduleException[],
  consultorio: Consultorio,
  fecha: string,
): ScheduleException | null {
  return exceptions.find((item) => item.consultorio === consultorio && item.fecha === fecha) ?? null;
}

/** «12:00 a 13:00» o «Sin almuerzo». */
export function lunchLabel(exception: Pick<ScheduleException, 'almuerzoInicio' | 'almuerzoFin'>): string {
  return exception.almuerzoInicio && exception.almuerzoFin
    ? `${exception.almuerzoInicio} a ${exception.almuerzoFin}`
    : 'Sin almuerzo';
}
