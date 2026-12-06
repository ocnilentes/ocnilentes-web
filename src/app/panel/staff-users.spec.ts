import { HttpErrorResponse } from '@angular/common/http';
import { StaffUser } from './panel.models';
import { fieldForError, nameError, newUserRequest, userChanges, usernameError } from './staff-users';

const ALL = ['SUPER_ADMIN', 'ADMIN', 'RECEPCION', 'DOCTOR', 'GESTOR_ORDENES'] as const;
const STAFF = ['RECEPCION', 'DOCTOR', 'GESTOR_ORDENES'] as const;

const form = (overrides = {}) => ({
  usuario: 'ana.ruiz',
  nombre: 'Ana Ruiz',
  rol: 'RECEPCION' as const,
  consultorio: '' as const,
  contrasena: 'secreta123',
  confirmacion: 'secreta123',
  ...overrides,
});

describe('staff users · validación igual a la del servidor', () => {
  it('accepts 3-60 characters of a-z 0-9 . _ - and lowercases', () => {
    expect(usernameError('ana')).toBeNull();
    expect(usernameError('Ana.Ruiz_2-x')).toBeNull();
    expect(usernameError('ab')).not.toBeNull();
    expect(usernameError('a'.repeat(61))).not.toBeNull();
    expect(usernameError('ana ruiz')).not.toBeNull();
    expect(usernameError('año')).not.toBeNull();
    expect(usernameError('')).toBe('Escribe el usuario.');
  });

  it('requires a name of at most 120 characters', () => {
    expect(nameError('  ')).toBe('Escribe el nombre.');
    expect(nameError('a'.repeat(120))).toBeNull();
    expect(nameError('a'.repeat(121))).not.toBeNull();
  });

  it('builds the create payload and checks password and confirmation', () => {
    expect(newUserRequest(form({ usuario: ' Ana.Ruiz ' }), [...ALL])).toEqual({
      payload: { usuario: 'ana.ruiz', contrasena: 'secreta123', nombre: 'Ana Ruiz', rol: 'RECEPCION' },
    });
    expect(newUserRequest(form({ contrasena: 'corta', confirmacion: 'corta' }), [...ALL])).toEqual({
      errors: { contrasena: 'La contraseña debe tener de 8 a 72 caracteres.' },
    });
    expect(newUserRequest(form({ contrasena: 'a'.repeat(73), confirmacion: 'a'.repeat(73) }), [...ALL])).toHaveProperty(
      'errors.contrasena',
    );
    expect(newUserRequest(form({ confirmacion: 'otra12345' }), [...ALL])).toEqual({
      errors: { confirmacion: 'Las contraseñas no coinciden.' },
    });
  });

  it('requires an office only for doctors', () => {
    expect(newUserRequest(form({ rol: 'DOCTOR' }), [...ALL])).toEqual({
      errors: { consultorio: 'Elige el consultorio de la doctora.' },
    });
    expect(newUserRequest(form({ rol: 'DOCTOR', consultorio: 'B' }), [...ALL])).toMatchObject({
      payload: { rol: 'DOCTOR', consultorio: 'B' },
    });
    expect(newUserRequest(form({ rol: 'GESTOR_ORDENES', consultorio: 'B' }), [...ALL])).not.toHaveProperty(
      'payload.consultorio',
    );
  });

  it('rejects a role the caller cannot assign', () => {
    expect(newUserRequest(form({ rol: 'ADMIN' }), [...STAFF])).toEqual({ errors: { rol: 'Elige un rol.' } });
  });

  it('sends only what changed when editing', () => {
    const ana: StaffUser = { id: 'u1', usuario: 'ana', nombre: 'Ana', rol: 'RECEPCION', activo: true };
    expect(userChanges(ana, { nombre: 'Ana', rol: 'RECEPCION', consultorio: '' }, [...STAFF], false)).toEqual({
      changes: {},
    });
    expect(userChanges(ana, { nombre: ' Ana Ruiz ', rol: 'DOCTOR', consultorio: 'A' }, [...STAFF], false)).toEqual({
      changes: { nombre: 'Ana Ruiz', rol: 'DOCTOR', consultorio: 'A' },
    });
    const doc: StaffUser = { ...ana, rol: 'DOCTOR', consultorio: 'A' };
    expect(userChanges(doc, { nombre: 'Ana', rol: 'DOCTOR', consultorio: 'B' }, [...STAFF], false)).toEqual({
      changes: { consultorio: 'B' },
    });
  });

  it('never changes the own role, even if the form says otherwise', () => {
    const me: StaffUser = { id: 's', usuario: 'root', nombre: 'Root', rol: 'SUPER_ADMIN', activo: true };
    expect(userChanges(me, { nombre: 'Dueña', rol: 'RECEPCION', consultorio: '' }, [...ALL], true)).toEqual({
      changes: { nombre: 'Dueña' },
    });
  });

  it('maps server codes to the field that caused them', () => {
    const error = (code: string) => new HttpErrorResponse({ status: 422, error: { code } });
    expect(fieldForError(error('USERNAME_TAKEN'))).toBe('usuario');
    expect(fieldForError(error('INVALID_PASSWORD'))).toBe('contrasena');
    expect(fieldForError(error('OFFICE_REQUIRED'))).toBe('consultorio');
    expect(fieldForError(error('LAST_SUPER_ADMIN'))).toBeNull();
  });
});
