import { Asistencia, Consultorio, ScheduleException } from './panel.models';

const STEP_MINUTES = 20;

export function weekdayOf(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

const WEEKDAYS = ['DOMINGO', 'LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];

export interface AgendaRow {
  hora: string;
  lunch: boolean;
}

export interface RowDraftInput {
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: string;
}

export type RowPlan =
  | { type: 'idle' }
  | { type: 'clear' }
  | { type: 'invalid'; message: string }
  | {
      type: 'write';
      nombre: string;
      cedula: string;
      telefono: string;
      observacion: string;
      asistencia: Asistencia | null;
    };

export function weekdayLabel(isoDate: string): string {
  return WEEKDAYS[weekdayOf(isoDate)] ?? '';
}

/** Horario normal de un consultorio ese día. */
export function regularHours(
  consultorio: Consultorio,
  isoDate: string,
): { entrada: string; salida: string; almuerzoInicio: string; almuerzoFin: string } {
  return consultorio === 'A' || weekdayOf(isoDate) === 6
    ? { entrada: '08:00', salida: '17:00', almuerzoInicio: '12:00', almuerzoFin: '13:00' }
    : { entrada: '09:00', salida: '18:00', almuerzoInicio: '13:00', almuerzoFin: '14:00' };
}

/**
 * Filas del día. Con un horario especial se usan sus horas. `occupied` son las horas con cita: si alguna
 * queda por fuera del horario se agrega su fila, para que ninguna cita desaparezca de la grilla.
 */
export function agendaRows(
  consultorio: Consultorio,
  isoDate: string,
  exception: ScheduleException | null = null,
  occupied: string[] = [],
): AgendaRow[] {
  const rows = scheduleRows(consultorio, isoDate, exception);
  const byHour = new Map(rows.map((row) => [row.hora, row]));
  for (const hora of occupied) {
    byHour.set(hora, { hora, lunch: false });
  }
  return [...byHour.values()].sort((left, right) => left.hora.localeCompare(right.hora));
}

function scheduleRows(consultorio: Consultorio, isoDate: string, exception: ScheduleException | null): AgendaRow[] {
  const bookable = slotsFor(consultorio, isoDate);
  if (bookable.length === 0) {
    return [];
  }
  if (exception) {
    const { entrada, salida, almuerzoInicio, almuerzoFin } = exception;
    return range(entrada, salida).map((hora) => ({
      hora,
      lunch: !!almuerzoInicio && !!almuerzoFin && hora >= almuerzoInicio && hora < almuerzoFin,
    }));
  }
  return [
    ...bookable.map((hora) => ({ hora, lunch: false })),
    ...lunchSlots(consultorio, isoDate).map((hora) => ({ hora, lunch: true })),
  ];
}

export interface AdditionalHours {
  grupo: string;
  horas: string[];
}

/**
 * Horas para un adicional: de 06:00 a 20:40, por fuera del horario del día. `available` descarta las que
 * ya tienen cita o están bloqueadas. Vacío si ese día no se atiende.
 */
export function additionalHours(
  consultorio: Consultorio,
  isoDate: string,
  exception: ScheduleException | null,
  available: (hora: string) => boolean,
): AdditionalHours[] {
  const rows = scheduleRows(consultorio, isoDate, exception);
  const working = rows
    .filter((row) => !row.lunch)
    .map((row) => row.hora)
    .sort();
  if (working.length === 0) {
    return [];
  }
  const free = range('06:00', '21:00').filter((hora) => !working.includes(hora) && available(hora));
  const first = working[0];
  const last = working[working.length - 1];
  return [
    { grupo: 'Antes de la entrada', horas: free.filter((hora) => hora < first) },
    { grupo: 'Almuerzo', horas: free.filter((hora) => hora > first && hora < last) },
    { grupo: 'Después de la salida', horas: free.filter((hora) => hora > last) },
  ].filter((group) => group.horas.length > 0);
}

export function planRowSave(draft: RowDraftInput, occupied: boolean): RowPlan {
  const nombre = draft.nombre.trim();
  const telefono = draft.telefono.trim();
  const observacion = draft.observacion.trim();
  const asistenciaRaw = draft.asistencia.trim();
  const identityEmpty = !nombre && !draft.cedula.trim() && !telefono;
  if (identityEmpty && !observacion && !asistenciaRaw) {
    return occupied ? { type: 'clear' } : { type: 'idle' };
  }
  if (identityEmpty) {
    return occupied ? { type: 'clear' } : { type: 'invalid', message: 'Escribe nombre, cédula y teléfono.' };
  }
  if (!nombre || !telefono) {
    return { type: 'invalid', message: 'Escribe nombre, cédula y teléfono.' };
  }
  const cedulaMessage = cedulaError(draft.cedula);
  if (cedulaMessage) {
    return { type: 'invalid', message: cedulaMessage };
  }
  if (asistenciaRaw && !isAsistencia(asistenciaRaw)) {
    return { type: 'invalid', message: 'Esa asistencia no está en la lista.' };
  }
  return {
    type: 'write',
    nombre,
    cedula: normalizeCedula(draft.cedula),
    telefono,
    observacion,
    asistencia: asistenciaRaw ? (asistenciaRaw as Asistencia) : null,
  };
}

export function slotsFor(consultorio: Consultorio, isoDate: string): string[] {
  const day = weekdayOf(isoDate);
  if (day === 0) {
    return [];
  }
  if (consultorio === 'A' || day === 6) {
    return [...range('08:00', '12:00'), ...range('13:00', '17:00')];
  }
  return [...range('09:00', '13:00'), ...range('14:00', '18:00')];
}

export function assignConsultorio(
  fecha: string,
  hora: string,
  taken: { fecha: string; hora: string; consultorio: Consultorio }[],
): Consultorio | null {
  const free = (['A', 'B'] as Consultorio[]).filter(
    (consultorio) =>
      slotsFor(consultorio, fecha).includes(hora) &&
      !taken.some((item) => item.fecha === fecha && item.hora === hora && item.consultorio === consultorio),
  );
  if (free.length === 0) {
    return null;
  }
  return [...free].sort(
    (left, right) => countOnDate(taken, fecha, left) - countOnDate(taken, fecha, right),
  )[0];
}

export function openTimes(
  fecha: string,
  taken: { fecha: string; hora: string; consultorio: Consultorio }[],
): string[] {
  const times = new Set<string>([...slotsFor('A', fecha), ...slotsFor('B', fecha)]);
  return [...times].filter((hora) => assignConsultorio(fecha, hora, taken) !== null).sort();
}

export function cedulaError(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 'Escribe el número de cédula, solo con números.';
  }
  if (trimmed.includes('.') || trimmed.includes(',')) {
    return 'Escribe la cédula solo con números, sin puntos ni comas.';
  }
  const digits = trimmed.replace(/[\s-]/g, '');
  if (!/^\d{6,10}$/.test(digits)) {
    return 'La cédula debe tener entre 6 y 10 dígitos.';
  }
  return null;
}

export function normalizeCedula(raw: string): string {
  return raw.trim().replace(/[\s-]/g, '');
}

function lunchSlots(consultorio: Consultorio, isoDate: string): string[] {
  const day = weekdayOf(isoDate);
  if (day === 0) {
    return [];
  }
  if (consultorio === 'A' || day === 6) {
    return ['12:00', '12:20', '12:40'];
  }
  return ['13:00', '13:20', '13:40'];
}

function isAsistencia(value: string): value is Asistencia {
  return value === 'CONFIRMO' || value === 'LLEGO' || value === 'ASISTIO' || value === 'NO_ASISTIO' || value === 'CANCELO';
}

function countOnDate(
  taken: { fecha: string; consultorio: Consultorio }[],
  fecha: string,
  consultorio: Consultorio,
): number {
  return taken.filter((item) => item.fecha === fecha && item.consultorio === consultorio).length;
}

function range(start: string, end: string): string[] {
  const slots: string[] = [];
  let cursor = toMinutes(start);
  const limit = toMinutes(end);
  while (cursor < limit) {
    slots.push(fromMinutes(cursor));
    cursor += STEP_MINUTES;
  }
  return slots;
}

function toMinutes(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

function fromMinutes(value: number): string {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
