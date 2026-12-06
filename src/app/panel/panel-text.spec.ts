import {
  ASISTENCIA_OPTIONS,
  ORDER_ABSENT_MESSAGE,
  asistenciaLabel,
  attendanceTone,
  formatNoticeTime,
  initialsOf,
  publicStatusMessage,
} from './panel-text';

describe('order notice time', () => {
  it('reads the Bogotá local time without shifting it', () => {
    expect(formatNoticeTime('2026-12-07T08:00:00')).toBe('el lunes 7 de diciembre a las 8:00 a. m.');
    expect(formatNoticeTime('2026-12-09T08:00')).toBe('el miércoles 9 de diciembre a las 8:00 a. m.');
    expect(formatNoticeTime('mañana')).toBe('mañana');
  });
});

describe('public order status', () => {
  it('shows only the status phrase', () => {
    expect(publicStatusMessage({ estado: 'LISTA', mensaje: 'Lista para recoger' })).toBe('Lista para recoger');
    expect(publicStatusMessage({ estado: 'ENTREGADA' })).toBe('Entregada');
    expect(publicStatusMessage({})).toBe(ORDER_ABSENT_MESSAGE);
  });
});

describe('attendance tones', () => {
  it('maps every attendance value, including the spreadsheet spellings', () => {
    expect(attendanceTone('CONFIRMO')).toBe('tone-confirmado');
    expect(attendanceTone('CONFIRMADO')).toBe('tone-confirmado');
    expect(attendanceTone('ASISTIO')).toBe('tone-asistio');
    expect(attendanceTone('NO ASISTIO')).toBe('tone-no-asistio');
    expect(attendanceTone('LLEGO')).toBe('tone-llego');
    expect(attendanceTone('')).toBe('');
    expect(attendanceTone('CANCELO')).toBe('');
  });
});

describe('avatar initials', () => {
  it('uses the first and last meaningful words', () => {
    expect(initialsOf('Esteban Escobar Quintero')).toBe('EQ');
    expect(initialsOf('Gestión de órdenes')).toBe('GÓ');
    expect(initialsOf('Consultorio A')).toBe('CA');
    expect(initialsOf('  recepción ')).toBe('R');
    expect(initialsOf('')).toBe('?');
    expect(initialsOf(undefined)).toBe('?');
  });
});

describe('attendance labels', () => {
  it('reads as Spanish text, not spreadsheet codes', () => {
    expect(asistenciaLabel('NO_ASISTIO')).toBe('No asistió');
    expect(asistenciaLabel('LLEGO')).toBe('Llegó');
    expect(asistenciaLabel(null)).toBe('');
    expect(ASISTENCIA_OPTIONS.map((option) => option.label)).toEqual([
      'Sin estado',
      'Confirmó',
      'Llegó',
      'Asistió',
      'No asistió',
    ]);
  });
});
