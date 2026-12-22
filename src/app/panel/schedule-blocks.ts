/**
 * Bloqueos de agenda en el panel: validación del formulario (igual a la del servidor, que es quien
 * la hace cumplir) y qué bloqueo afecta una fila de la grilla de citas.
 */
import { Consultorio, CreateScheduleBlockRequest, ScheduleBlock } from './panel.models';

export const MAX_BLOCK_DAYS = 92;
export const MAX_REASON = 200;

export type BlockField = 'fecha' | 'fechaFin' | 'horaInicio' | 'horaFin' | 'motivo';
export type BlockErrors = Partial<Record<BlockField, string>>;

export interface BlockFormValue {
  fecha: string;
  fechaFin: string;
  diaCompleto: boolean;
  horaInicio: string;
  horaFin: string;
  consultorio: Consultorio | 'AMBOS';
  motivo: string;
}

/** De 06:00 a 21:00: también las horas que solo existen en un horario especial. */
export function blockTimeOptions(): string[] {
  return timeOptions(6, 21);
}

/** Horas en pasos de 20 minutos, ambas incluidas. */
export function timeOptions(fromHour: number, toHour: number): string[] {
  const options: string[] = [];
  for (let minutes = fromHour * 60; minutes <= toHour * 60; minutes += 20) {
    options.push(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
  }
  return options;
}

export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const SLOT_TIME = /^([01]\d|2[0-3]):(00|20|40)$/;

export function newBlockRequest(
  value: BlockFormValue,
  today: string,
): { payload: CreateScheduleBlockRequest } | { errors: BlockErrors } {
  const errors: BlockErrors = {};
  const fecha = value.fecha.trim();
  const fechaFin = value.fechaFin.trim();
  if (!ISO_DATE.test(fecha)) {
    errors.fecha = 'Elige la fecha.';
  } else if (fecha < today) {
    errors.fecha = 'No se pueden bloquear fechas pasadas.';
  }
  if (fechaFin && ISO_DATE.test(fecha)) {
    if (!ISO_DATE.test(fechaFin) || fechaFin < fecha) {
      errors.fechaFin = 'La fecha final no puede ser anterior a la inicial.';
    } else if (daysBetween(fecha, fechaFin) + 1 > MAX_BLOCK_DAYS) {
      errors.fechaFin = `Bloquea como máximo ${MAX_BLOCK_DAYS} días a la vez.`;
    }
  }
  if (!value.diaCompleto) {
    if (!SLOT_TIME.test(value.horaInicio)) {
      errors.horaInicio = 'Elige la hora de inicio.';
    }
    if (!SLOT_TIME.test(value.horaFin)) {
      errors.horaFin = 'Elige la hora final.';
    } else if (SLOT_TIME.test(value.horaInicio) && value.horaFin <= value.horaInicio) {
      errors.horaFin = 'La hora final debe ser posterior a la de inicio.';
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
      fecha,
      ...(fechaFin && fechaFin !== fecha ? { fechaFin } : {}),
      ...(value.diaCompleto ? {} : { horaInicio: value.horaInicio, horaFin: value.horaFin }),
      consultorio: value.consultorio === 'AMBOS' ? null : value.consultorio,
      motivo,
    },
  };
}

/** Bloqueo que cubre esa hora en ese consultorio, o null. `horaFin` no se incluye. */
export function blockFor(
  blocks: ScheduleBlock[],
  consultorio: Consultorio,
  fecha: string,
  hora: string,
): ScheduleBlock | null {
  return (
    blocks.find(
      (block) =>
        block.fecha === fecha &&
        (block.consultorio === null || block.consultorio === consultorio) &&
        (block.diaCompleto || (!!block.horaInicio && !!block.horaFin && hora >= block.horaInicio && hora < block.horaFin)),
    ) ?? null
  );
}

/** «Día completo» o «10:00 a 12:00». */
export function blockScheduleLabel(block: Pick<ScheduleBlock, 'diaCompleto' | 'horaInicio' | 'horaFin'>): string {
  return block.diaCompleto || !block.horaInicio || !block.horaFin
    ? 'Día completo'
    : `${block.horaInicio} a ${block.horaFin}`;
}

export function blockOfficeLabel(consultorio: Consultorio | null): string {
  return consultorio ? `Consultorio ${consultorio}` : 'Ambos consultorios';
}
