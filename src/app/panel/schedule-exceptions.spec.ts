import { scheduleExceptionFromWire, scheduleExceptionToWire } from './panel-wire';
import { exceptionForm, exceptionRequest, lunchLabel, newExceptionForm, withDate } from './schedule-exceptions';

const TODAY = '2026-12-22';
// Martes 29 y sábado 2 de enero.
const base = { ...newExceptionForm('A', '2026-12-29'), entrada: '07:00', salida: '15:00' };

describe('horarios especiales', () => {
  it('starts from the regular hours of the office and the day', () => {
    expect(newExceptionForm('A', '2026-12-29')).toMatchObject({ entrada: '08:00', salida: '17:00', almuerzoInicio: '12:00' });
    const b = newExceptionForm('B', '2026-12-29');
    expect(b).toMatchObject({ entrada: '09:00', salida: '18:00', almuerzoInicio: '13:00' });
    expect(withDate(b, '2027-01-02')).toMatchObject({ fecha: '2027-01-02', entrada: '08:00', salida: '17:00' });
    expect(withDate({ ...b, entrada: '10:00' }, '2027-01-02')).toMatchObject({ entrada: '10:00', salida: '18:00' });
  });

  it('builds the request, with and without lunch', () => {
    expect(exceptionRequest({ ...base, motivo: ' Cirugía ' }, TODAY)).toEqual({
      payload: {
        consultorio: 'A', fecha: '2026-12-29', entrada: '07:00', salida: '15:00', almuerzoInicio: '12:00',
        almuerzoFin: '13:00', motivo: 'Cirugía',
      },
    });
    expect(exceptionRequest({ ...base, conAlmuerzo: false, fechaFin: '2026-12-31' }, TODAY)).toMatchObject({
      payload: { fechaFin: '2026-12-31', almuerzoInicio: null, almuerzoFin: null },
    });
  });

  it('sends no office when it applies to both', () => {
    const both = { ...base, consultorio: 'AMBOS' as const };
    const result = exceptionRequest(both, TODAY);
    expect('payload' in result && scheduleExceptionToWire(result.payload).office).toBeNull();
    expect(withDate(both, '2026-12-30')).toMatchObject({ consultorio: 'AMBOS', entrada: '07:00', salida: '15:00' });
  });

  it('checks dates and times like the server', () => {
    const errors = (overrides: object) => {
      const result = exceptionRequest({ ...base, ...overrides }, TODAY);
      return 'errors' in result ? Object.keys(result.errors) : [];
    };
    expect(errors({ fecha: '2026-12-01' })).toEqual(['fecha']);
    expect(errors({ fechaFin: '2026-12-28' })).toEqual(['fechaFin']);
    expect(errors({ fechaFin: '2027-03-31' })).toEqual(['fechaFin']);
    expect(errors({ salida: '07:00', conAlmuerzo: false })).toEqual(['salida']);
    expect(errors({ salida: '13:00' })).toEqual(['almuerzoFin']);
    expect(errors({ entrada: '12:00' })).toEqual(['almuerzoInicio']);
    expect(errors({ almuerzoFin: '12:00' })).toEqual(['almuerzoFin']);
    expect(errors({ motivo: 'x'.repeat(201) })).toEqual(['motivo']);
  });

  it('maps the English contract both ways', () => {
    const exception = scheduleExceptionFromWire({
      id: 'e1', date: '2026-12-29', office: 'A', startTime: '07:00', endTime: '15:00', lunchStart: null, lunchEnd: null,
      reason: null, updatedBy: 'Ana',
    });
    expect(exception).toEqual({
      id: 'e1', fecha: '2026-12-29', consultorio: 'A', entrada: '07:00', salida: '15:00', almuerzoInicio: null,
      almuerzoFin: null, motivo: '', guardadoPor: 'Ana',
    });
    expect(lunchLabel(exception)).toBe('Sin almuerzo');
    expect(exceptionForm(exception)).toMatchObject({ entrada: '07:00', conAlmuerzo: false });
    const result = exceptionRequest(base, TODAY);
    expect('payload' in result && scheduleExceptionToWire(result.payload)).toEqual({
      date: '2026-12-29', endDate: null, office: 'A', startTime: '07:00', endTime: '15:00', lunchStart: '12:00',
      lunchEnd: '13:00', reason: null,
    });
  });
});
