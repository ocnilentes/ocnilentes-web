import {
  additionalHours,
  agendaRows,
  assignConsultorio,
  cedulaError,
  normalizeCedula,
  openTimes,
  planRowSave,
  slotsFor,
  weekdayOf,
} from './appointment-schedule';

describe('appointment schedule', () => {
  it('follows the Agendify hours and skips Sunday', () => {
    expect(weekdayOf('2026-11-29')).toBe(0);
    expect(slotsFor('A', '2026-11-29')).toEqual([]);
    expect(slotsFor('A', '2026-11-30')).toContain('08:00');
    expect(slotsFor('B', '2026-11-30')).not.toContain('08:00');
    expect(slotsFor('B', '2026-11-30')).toContain('09:00');
    expect(slotsFor('B', '2026-12-05')).toContain('08:00');
  });

  it('assigns the consultorio with fewer appointments that still has the slot', () => {
    const taken = [{ fecha: '2026-12-01', hora: '09:00', consultorio: 'B' as const }];
    expect(assignConsultorio('2026-12-01', '09:00', taken)).toBe('A');
    expect(openTimes('2026-12-01', taken)).toContain('08:00');
    expect(
      openTimes('2026-12-01', [{ fecha: '2026-12-01', hora: '09:00', consultorio: 'A' }, ...taken]),
    ).not.toContain('09:00');
  });

  it('shows every hour of the excel sheet, including lunch', () => {
    const mondayA = agendaRows('A', '2026-11-30');
    const mondayB = agendaRows('B', '2026-11-30');
    expect(mondayA[0]).toEqual({ hora: '08:00', lunch: false });
    expect(mondayA.find((row) => row.hora === '12:00')).toEqual({ hora: '12:00', lunch: true });
    expect(mondayA.find((row) => row.hora === '13:00')).toEqual({ hora: '13:00', lunch: false });
    expect(mondayB[0]).toEqual({ hora: '09:00', lunch: false });
    expect(mondayB.filter((row) => row.lunch).map((row) => row.hora)).toEqual(['13:00', '13:20', '13:40']);
    expect(mondayB.at(-1)?.hora).toBe('17:40');
    expect(agendaRows('B', '2026-12-05').find((row) => row.hora === '12:20')?.lunch).toBe(true);
    expect(agendaRows('A', '2026-11-29')).toEqual([]);
  });

  it('offers additional hours only outside the hours of that day', () => {
    const all = additionalHours('A', '2026-11-30', null, () => true);
    expect(all.map((group) => group.grupo)).toEqual(['Antes de la entrada', 'Almuerzo', 'Después de la salida']);
    expect(all[0].horas[0]).toBe('06:00');
    expect(all[0].horas.at(-1)).toBe('07:40');
    expect(all[1].horas).toEqual(['12:00', '12:20', '12:40']);
    expect(all[2].horas[0]).toBe('17:00');
    expect(all[2].horas.at(-1)).toBe('20:40');
    expect(additionalHours('A', '2026-11-30', null, (hora) => hora === '12:20')).toEqual([
      { grupo: 'Almuerzo', horas: ['12:20'] },
    ]);
    expect(additionalHours('A', '2026-11-29', null, () => true)).toEqual([]);
  });

  it('saves a filled row and clears an occupied one', () => {
    expect(
      planRowSave({ nombre: 'Ana', cedula: '123 456', telefono: '3001112233', observacion: '', asistencia: 'LLEGO' }, false),
    ).toMatchObject({ type: 'write', cedula: '123456', asistencia: 'LLEGO' });
    expect(planRowSave({ nombre: '', cedula: '', telefono: '', observacion: '', asistencia: '' }, true).type).toBe('clear');
    expect(planRowSave({ nombre: '', cedula: '', telefono: '', observacion: '', asistencia: '' }, false).type).toBe('idle');
    expect(planRowSave({ nombre: 'Ana', cedula: '', telefono: '300', observacion: '', asistencia: '' }, false).type).toBe(
      'invalid',
    );
  });

  it('validates the cedula the same way as Agendify', () => {
    expect(cedulaError('12.345')).toContain('sin puntos');
    expect(cedulaError('12345')).toContain('6 y 10');
    expect(cedulaError('123456')).toBeNull();
    expect(normalizeCedula('123 456')).toBe('123456');
  });
});
