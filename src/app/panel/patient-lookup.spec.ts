import { PatientLookup } from './panel.models';
import { clearAutofill, fillPatient, patientNotice } from './patient-lookup';

const ANA: PatientLookup = { encontrado: true, nombre: 'Ana Pérez', telefono: '3001234567' };

describe('patient lookup', () => {
  const text = (fila: { nombre: string; telefono: string }, paciente = ANA) =>
    patientNotice({ estado: 'listo', paciente }, fila)?.texto;

  it('compares phones without spaces nor the 57 prefix, and names without case nor accents', () => {
    for (const telefono of ['3001234567', '300 123 4567', '573001234567', '+57 300 123 4567']) {
      expect(text({ nombre: ' ana  perez ', telefono })).toBe('✓ Paciente registrado');
    }
    expect(text({ nombre: 'Ana Pérez', telefono: '3009999999' })).toBe(
      '✓ Registrado como Ana Pérez',
    );
    expect(text({ nombre: 'Luis', telefono: '' })).toBe('✓ Registrado como Ana Pérez');
  });

  it('only asks for the phone while nobody has written one', () => {
    const sinCelular = { ...ANA, telefono: '' };
    expect(text({ nombre: 'Ana Pérez', telefono: '' }, sinCelular)).toBe(
      '✓ Paciente registrado · falta el celular',
    );
    expect(text({ nombre: 'Ana Pérez', telefono: '300' }, sinCelular)).toBe(
      '✓ Paciente registrado',
    );
  });

  it('fills the empty fields and clears only what it filled', () => {
    const filled = fillPatient({ nombre: '', telefono: '300 123 4567', auto: {} }, ANA);
    expect(filled).toMatchObject({ nombre: 'Ana Pérez', telefono: '300 123 4567' });
    expect(clearAutofill(filled)).toMatchObject({ nombre: '', telefono: '300 123 4567' });
  });

  it('fills nothing when something written belongs to someone else', () => {
    for (const fila of [
      { nombre: 'Luis', telefono: '' },
      { nombre: '', telefono: '3110000000' },
    ]) {
      expect(fillPatient({ ...fila, auto: {} }, ANA)).toMatchObject({ ...fila, auto: {} });
      expect(text(fila)).toBe('✓ Registrado como Ana Pérez');
    }
  });

  it('keeps the written phone when replacing with a patient without phone', () => {
    const fila = { nombre: 'Luis', telefono: '3110000000', auto: {} };
    expect(fillPatient(fila, { ...ANA, telefono: '' }, true)).toMatchObject({
      nombre: 'Ana Pérez',
      telefono: '3110000000',
    });
  });
});
