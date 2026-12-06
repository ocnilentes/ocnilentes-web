import { HttpErrorResponse } from '@angular/common/http';
import { blockConflictsFromError, scheduleBlockCreateToWire, scheduleBlockFromWire } from './panel-wire';
import { ScheduleBlock } from './panel.models';
import { BlockFormValue, blockFor, blockScheduleLabel, blockTimeOptions, newBlockRequest } from './schedule-blocks';

const TODAY = '2026-12-07';
const form = (overrides: Partial<BlockFormValue> = {}): BlockFormValue => ({
  fecha: '2026-12-10',
  fechaFin: '',
  diaCompleto: true,
  horaInicio: '',
  horaFin: '',
  consultorio: 'AMBOS',
  motivo: '',
  ...overrides,
});

describe('bloqueos de agenda · formulario', () => {
  it('builds a full-day block for both offices', () => {
    expect(newBlockRequest(form({ motivo: '  Cierre  ' }), TODAY)).toEqual({
      payload: { fecha: '2026-12-10', consultorio: null, motivo: 'Cierre' },
    });
  });

  it('builds a time range for one office and a date range', () => {
    expect(
      newBlockRequest(
        form({ fechaFin: '2026-12-12', diaCompleto: false, horaInicio: '10:00', horaFin: '12:00', consultorio: 'B' }),
        TODAY,
      ),
    ).toEqual({
      payload: { fecha: '2026-12-10', fechaFin: '2026-12-12', horaInicio: '10:00', horaFin: '12:00', consultorio: 'B', motivo: '' },
    });
  });

  it('checks dates, times and reason like the server', () => {
    expect(newBlockRequest(form({ fecha: '2026-12-01' }), TODAY)).toEqual({
      errors: { fecha: 'No se pueden bloquear fechas pasadas.' },
    });
    expect(newBlockRequest(form({ fechaFin: '2026-12-09' }), TODAY)).toHaveProperty('errors.fechaFin');
    expect(newBlockRequest(form({ fechaFin: '2027-03-15' }), TODAY)).toEqual({
      errors: { fechaFin: 'Bloquea como máximo 92 días a la vez.' },
    });
    expect(newBlockRequest(form({ diaCompleto: false, horaInicio: '11:00', horaFin: '10:00' }), TODAY)).toEqual({
      errors: { horaFin: 'La hora final debe ser posterior a la de inicio.' },
    });
    expect(newBlockRequest(form({ diaCompleto: false }), TODAY)).toEqual({
      errors: { horaInicio: 'Elige la hora de inicio.', horaFin: 'Elige la hora final.' },
    });
    expect(newBlockRequest(form({ motivo: 'x'.repeat(201) }), TODAY)).toHaveProperty('errors.motivo');
  });

  it('offers 20-minute steps from 08:00 to 18:00', () => {
    const options = blockTimeOptions();
    expect(options[0]).toBe('08:00');
    expect(options[1]).toBe('08:20');
    expect(options.at(-1)).toBe('18:00');
  });
});

describe('bloqueos de agenda · grilla y servidor', () => {
  const day: ScheduleBlock = {
    id: 'b1', fecha: '2026-12-10', horaInicio: null, horaFin: null, consultorio: 'A', diaCompleto: true, motivo: '', creadoPor: null,
  };
  const range: ScheduleBlock = {
    ...day, id: 'b2', consultorio: null, diaCompleto: false, horaInicio: '10:00', horaFin: '11:00',
  };

  it('finds the block of a row; the end time is exclusive', () => {
    expect(blockFor([day], 'A', '2026-12-10', '08:00')?.id).toBe('b1');
    expect(blockFor([day], 'B', '2026-12-10', '08:00')).toBeNull();
    expect(blockFor([range], 'B', '2026-12-10', '10:40')?.id).toBe('b2');
    expect(blockFor([range], 'B', '2026-12-10', '11:00')).toBeNull();
    expect(blockFor([range], 'B', '2026-12-11', '10:00')).toBeNull();
    expect(blockScheduleLabel(range)).toBe('10:00 a 11:00');
    expect(blockScheduleLabel(day)).toBe('Día completo');
  });

  it('maps the English contract both ways', () => {
    expect(
      scheduleBlockFromWire({
        id: 'b1', date: '2026-12-10', startTime: '10:00', endTime: '12:00', office: null, fullDay: false,
        reason: 'Reunión', createdBy: 'Ana',
      }),
    ).toEqual({
      id: 'b1', fecha: '2026-12-10', horaInicio: '10:00', horaFin: '12:00', consultorio: null, diaCompleto: false,
      motivo: 'Reunión', creadoPor: 'Ana',
    });
    expect(scheduleBlockCreateToWire({ fecha: '2026-12-10', consultorio: 'A', motivo: ' ' })).toEqual({
      date: '2026-12-10', endDate: null, startTime: null, endTime: null, office: 'A', reason: null,
    });
  });

  it('reads the appointments that block a 409', () => {
    const error = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'SCHEDULE_BLOCK_CONFLICT',
        details: { conflicts: [{ id: 'c1', date: '2026-12-10', time: '10:20', office: 'B', patientName: 'Ana Pérez' }] },
      },
    });
    expect(blockConflictsFromError(error)).toEqual([
      { fecha: '2026-12-10', hora: '10:20', consultorio: 'B', nombre: 'Ana Pérez' },
    ]);
    expect(blockConflictsFromError(new HttpErrorResponse({ status: 422, error: { code: 'PAST_DATE' } }))).toEqual([]);
  });
});
