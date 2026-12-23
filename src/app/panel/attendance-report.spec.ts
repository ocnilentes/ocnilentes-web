import { comparisonLabel, periodLabel, periodStart, shiftPeriod } from './attendance-report';

describe('reporte de asistencia · períodos', () => {
  it('starts the week on Monday', () => {
    // 22/12/2026 es martes; 27/12/2026, domingo.
    expect(periodStart('SEMANA', '2026-12-21')).toBe('2026-12-21');
    expect(periodStart('SEMANA', '2026-12-22')).toBe('2026-12-21');
    expect(periodStart('SEMANA', '2026-12-27')).toBe('2026-12-21');
    expect(periodStart('MES', '2026-12-22')).toBe('2026-12-01');
    expect(periodStart('ANIO', '2026-12-22')).toBe('2026-01-01');
  });

  it('moves between periods, skipping Sundays by day', () => {
    expect(shiftPeriod('DIA', '2026-12-21', -1)).toBe('2026-12-19');
    expect(shiftPeriod('DIA', '2026-12-19', 1)).toBe('2026-12-21');
    expect(shiftPeriod('SEMANA', '2026-12-30', 1)).toBe('2027-01-04');
    expect(shiftPeriod('MES', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftPeriod('MES', '2027-03-31', -1)).toBe('2027-02-01');
    expect(shiftPeriod('ANIO', '2026-12-22', -1)).toBe('2025-01-01');
  });

  it('compares with the previous period', () => {
    const november = { desde: '2026-11-01', asistieron: 100 };
    expect(comparisonLabel('MES', 112, november, true)).toBe('12 % más que en noviembre a la misma fecha');
    expect(comparisonLabel('MES', 75, november, false)).toBe('25 % menos que en noviembre');
    expect(comparisonLabel('ANIO', 100, { desde: '2025-01-01', asistieron: 100 }, false)).toBe('Casi igual que en 2025');
    expect(comparisonLabel('SEMANA', 5, { desde: '2026-12-14', asistieron: 0 }, false)).toBe('');
  });

  it('names each period', () => {
    expect(periodLabel('DIA', '2026-12-22')).toBe('Martes 22 de diciembre de 2026');
    expect(periodLabel('SEMANA', '2026-12-22')).toBe('Del 21 de diciembre de 2026 al 26 de diciembre de 2026');
    expect(periodLabel('MES', '2026-12-22')).toBe('Diciembre de 2026');
    expect(periodLabel('ANIO', '2026-12-22')).toBe('Año 2026');
  });
});
