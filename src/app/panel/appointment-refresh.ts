/**
 * Refresco automático de la agenda: qué pasa con una fila que alguien está escribiendo cuando la cita
 * cambia en el servidor. Lo escrito nunca se borra solo; quien edita decide.
 */
import { asistenciaLabel } from './panel-text';
import { Appointment } from './panel.models';

/** Cada cuánto se vuelve a pedir la agenda con la pestaña visible. */
export const REFRESH_MS = 15_000;
/** Una petición colgada no puede frenar los refrescos siguientes. */
export const REFRESH_TIMEOUT_MS = 30_000;

export interface RowFields {
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: string;
}

/**
 * - `cambio`: la misma cita tiene otros datos.
 * - `ocupada`: en esa hora ahora hay otra cita, o la misma pasó a otro paciente (desde la hoja).
 * - `cancelada`: la cita que se editaba ya no existe.
 * - `bloqueada`: la hora quedó bloqueada y sin cita.
 */
export type RowConflict = 'cambio' | 'ocupada' | 'cancelada' | 'bloqueada';

export function sameFields(row: RowFields, cita: Appointment | null): boolean {
  return (
    row.nombre === (cita?.nombre ?? '') &&
    row.cedula === (cita?.cedula ?? '') &&
    row.telefono === (cita?.telefono ?? '') &&
    row.observacion === (cita?.observacion ?? '') &&
    row.asistencia === (cita?.asistencia ?? '')
  );
}

/**
 * Choque de una fila con cambios sin guardar.
 * @param base cita que se veía al empezar a editar
 * @param actual cita que hay ahora en esa hora
 */
export function rowConflict(
  row: RowFields,
  base: Appointment | null,
  actual: Appointment | null,
  blocked: boolean,
): RowConflict | null {
  if (sameFields(row, actual)) {
    return null;
  }
  if (!actual) {
    if (blocked) {
      return 'bloqueada';
    }
    return base ? 'cancelada' : null;
  }
  if (base?.id !== actual.id || base.cedula !== actual.cedula) {
    return 'ocupada';
  }
  return sameFields({ ...base, asistencia: base.asistencia ?? '' }, actual) ? null : 'cambio';
}

/** Lo que cambió quien edita, sobre la cita actual: lo que no tocó (un «Confirmó» del bot) no se pierde. */
export function mergeMine<T extends RowFields>(row: T, base: Appointment | null, actual: Appointment | null): T {
  // Con otra cédula la fila es de otro paciente: no hereda la asistencia ni la nota del anterior.
  if (!base || !actual || row.cedula !== base.cedula) {
    return row;
  }
  const next = { ...row };
  for (const field of ['nombre', 'cedula', 'telefono', 'observacion', 'asistencia'] as const) {
    if (row[field] === (base[field] ?? '')) {
      (next as RowFields)[field] = actual[field] ?? '';
    }
  }
  return next;
}

/** En una hora ocupada o bloqueada no se puede insistir: se pisaría la cita de otro paciente. */
export function canKeepMine(conflict: RowConflict): boolean {
  return conflict === 'cambio' || conflict === 'cancelada';
}

export function conflictText(conflict: RowConflict, actual: Appointment | null): string {
  switch (conflict) {
    case 'cambio':
      return `Esta cita cambió mientras la editabas. Ahora dice: ${summary(actual)}.`;
    case 'ocupada':
      return `Esta hora ya la ocupó otra cita: ${summary(actual)}.`;
    case 'cancelada':
      return 'Esta cita se canceló mientras la editabas. Si conservas lo tuyo, al guardar se crea de nuevo.';
    case 'bloqueada':
      return 'Esta hora se bloqueó mientras la editabas y ya no se puede agendar.';
  }
}

function summary(cita: Appointment | null): string {
  if (!cita) {
    return '';
  }
  return [
    cita.nombre,
    cita.cedula,
    cita.telefono,
    cita.observacion,
    cita.asistencia ? asistenciaLabel(cita.asistencia) : 'sin asistencia',
  ]
    .filter(Boolean)
    .join(' · ');
}
