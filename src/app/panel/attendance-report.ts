/** Reporte de asistencia: qué días cubre cada período y cómo se pasa de uno a otro. */
import { AttendancePeriod } from './panel.models';
import { weekdayOf } from './appointment-schedule';
import { addIsoDays } from './panel-access';
import { formatIsoDate } from './panel-text';

/** Primer día del período que contiene `iso`. La semana empieza el lunes. */
export function periodStart(periodo: AttendancePeriod, iso: string): string {
  switch (periodo) {
    case 'DIA':
      return iso;
    case 'SEMANA':
      return addIsoDays(iso, -((weekdayOf(iso) + 6) % 7));
    case 'MES':
      return `${iso.slice(0, 7)}-01`;
    case 'ANIO':
      return `${iso.slice(0, 4)}-01-01`;
  }
}

/** Inicio del período anterior (`step` -1) o siguiente (1). Entre días se salta el domingo: no hay agenda. */
export function shiftPeriod(periodo: AttendancePeriod, iso: string, step: 1 | -1): string {
  const start = periodStart(periodo, iso);
  if (periodo === 'DIA') {
    const day = addIsoDays(start, step);
    return weekdayOf(day) === 0 ? addIsoDays(day, step) : day;
  }
  if (periodo === 'SEMANA') {
    return addIsoDays(start, 7 * step);
  }
  const [year, month] = start.split('-').map(Number);
  const next = periodo === 'ANIO' ? new Date(Date.UTC(year + step, 0, 1)) : new Date(Date.UTC(year, month - 1 + step, 1));
  return next.toISOString().slice(0, 10);
}

/** «Martes 22 de diciembre de 2026», «Del 21 … al 26 …», «Diciembre de 2026» o «Año 2026». */
export function periodLabel(periodo: AttendancePeriod, iso: string): string {
  const start = periodStart(periodo, iso);
  switch (periodo) {
    case 'DIA':
      return dayLabel(start);
    case 'SEMANA':
      return `Del ${formatIsoDate(start)} al ${formatIsoDate(addIsoDays(start, 5))}`;
    case 'MES':
      return `${monthLabel(start)} de ${start.slice(0, 4)}`;
    case 'ANIO':
      return `Año ${start.slice(0, 4)}`;
  }
}

/** «12 % más que en noviembre a la misma fecha»; vacío si antes no hubo pacientes con que comparar. */
export function comparisonLabel(
  periodo: AttendancePeriod,
  asistieron: number,
  anterior: { desde: string; asistieron: number },
  enCurso: boolean,
): string {
  if (periodo === 'DIA' || anterior.asistieron === 0) {
    return '';
  }
  const before = {
    SEMANA: 'la semana anterior',
    MES: `en ${monthLabel(anterior.desde).toLocaleLowerCase('es-CO')}`,
    ANIO: `en ${anterior.desde.slice(0, 4)}`,
  }[periodo];
  const until = enCurso ? ' a la misma fecha' : '';
  const change = Math.round(((asistieron - anterior.asistieron) / anterior.asistieron) * 100);
  return change === 0
    ? `Casi igual que ${before}${until}`
    : `${Math.abs(change)} % ${change > 0 ? 'más' : 'menos'} que ${before}${until}`;
}

export function isSunday(iso: string): boolean {
  return weekdayOf(iso) === 0;
}

export function dayLabel(iso: string): string {
  return `${named(iso, { weekday: 'long' })} ${formatIsoDate(iso)}`;
}

/** Nombre de un renglón: el mes en el reporte del año; el día en los demás. */
export function rowLabel(periodo: AttendancePeriod, desde: string): string {
  return periodo === 'ANIO' ? monthLabel(desde) : dayLabel(desde);
}

export function monthLabel(iso: string): string {
  return named(iso, { month: 'long' });
}

function named(iso: string, options: Intl.DateTimeFormatOptions): string {
  const text = new Intl.DateTimeFormat('es-CO', { ...options, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  return text.charAt(0).toLocaleUpperCase('es-CO') + text.slice(1);
}
