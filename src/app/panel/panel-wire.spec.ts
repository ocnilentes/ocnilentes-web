import {
  ownPasswordToWire,
  roleFromWire,
  roleToWire,
  staffUserCreateToWire,
  staffUserFromWire,
  staffUserUpdateToWire,
  userFromWire,
} from './panel-wire';

describe('panel-wire · roles y usuarios', () => {
  it('maps every server role to the panel role and back', () => {
    expect(roleFromWire('SUPER_ADMIN')).toBe('SUPER_ADMIN');
    expect(roleFromWire('ADMIN')).toBe('ADMIN');
    expect(roleFromWire('DOCTOR')).toBe('DOCTOR');
    expect(roleFromWire('RECEPTIONIST')).toBe('RECEPCION');
    expect(roleFromWire('ORDER_MANAGER')).toBe('GESTOR_ORDENES');
    expect(roleToWire('SUPER_ADMIN')).toBe('SUPER_ADMIN');
    expect(roleToWire('RECEPCION')).toBe('RECEPTIONIST');
    expect(roleToWire('GESTOR_ORDENES')).toBe('ORDER_MANAGER');
  });

  it('treats an unknown role as SIN_ACCESO instead of undefined', () => {
    expect(roleFromWire('AUDITOR')).toBe('SIN_ACCESO');
    expect(roleFromWire('toString')).toBe('SIN_ACCESO');
    expect(roleFromWire(undefined)).toBe('SIN_ACCESO');
    expect(userFromWire({ id: 'x', name: 'Nuevo', role: 'AUDITOR' })).toEqual({ id: 'x', nombre: 'Nuevo', rol: 'SIN_ACCESO' });
  });

  it('maps the SUPER_ADMIN login user', () => {
    expect(userFromWire({ id: 's', name: 'Dueña', role: 'SUPER_ADMIN' })).toEqual({
      id: 's',
      nombre: 'Dueña',
      rol: 'SUPER_ADMIN',
    });
  });

  it('maps a staff user, with office only for doctors', () => {
    expect(
      staffUserFromWire({ id: 'u1', username: 'ana.doc', name: 'Ana', role: 'DOCTOR', office: 'B', active: false }),
    ).toEqual({ id: 'u1', usuario: 'ana.doc', nombre: 'Ana', rol: 'DOCTOR', consultorio: 'B', activo: false });
    expect(staffUserFromWire({ id: 'u2', username: 'rec', name: 'Rec', role: 'RECEPTIONIST', active: true })).toEqual({
      id: 'u2',
      usuario: 'rec',
      nombre: 'Rec',
      rol: 'RECEPCION',
      activo: true,
    });
  });

  it('sends office null for non doctors when creating', () => {
    expect(
      staffUserCreateToWire({ usuario: 'ana', contrasena: '12345678', nombre: 'Ana', rol: 'RECEPCION', consultorio: 'A' }),
    ).toEqual({ username: 'ana', password: '12345678', name: 'Ana', role: 'RECEPTIONIST', office: null });
    expect(
      staffUserCreateToWire({ usuario: 'doc', contrasena: '12345678', nombre: 'Doc', rol: 'DOCTOR', consultorio: 'A' }),
    ).toEqual({ username: 'doc', password: '12345678', name: 'Doc', role: 'DOCTOR', office: 'A' });
  });

  it('sends only the changed fields on PATCH', () => {
    expect(staffUserUpdateToWire({ activo: false })).toEqual({ active: false });
    expect(staffUserUpdateToWire({ nombre: 'Ana Ruiz', rol: 'DOCTOR', consultorio: 'B' })).toEqual({
      name: 'Ana Ruiz',
      role: 'DOCTOR',
      office: 'B',
    });
    expect(staffUserUpdateToWire({ rol: 'GESTOR_ORDENES' })).toEqual({ role: 'ORDER_MANAGER' });
    expect(ownPasswordToWire({ actual: 'vieja', nueva: 'nueva123' })).toEqual({
      currentPassword: 'vieja',
      newPassword: 'nueva123',
    });
  });
});
