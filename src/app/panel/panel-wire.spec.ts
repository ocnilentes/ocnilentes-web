import {
  newOrderToWire,
  orderFromWire,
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

describe('panel-wire · órdenes sin costo', () => {
  it('does not send the cost when it is empty and shows unknown cost and profit as null', () => {
    const nueva = {
      numeroOrden: 'OC-1',
      laboratorio: 'Lab',
      fechaVenta: '2026-11-30',
      nombrePaciente: 'Ana',
      telefono: '3001112233',
      tipoLente: 'Monofocal',
      costo: null,
      precio: 150000,
      casilla: '4',
    };
    expect(newOrderToWire(nueva)).not.toHaveProperty('cost');
    expect(newOrderToWire({ ...nueva, costo: 80000 })).toMatchObject({ cost: 80000, price: 150000 });
    expect(newOrderToWire(nueva)).not.toHaveProperty('status');
    expect(newOrderToWire({ ...nueva, estado: 'LISTA' })).not.toHaveProperty('status');
    expect(newOrderToWire({ ...nueva, estado: 'ENTREGADA' })).toMatchObject({ status: 'DELIVERED', storageSlot: '4' });

    const orden = orderFromWire({
      id: 'o1',
      orderNumber: 'OC-1',
      laboratory: 'Lab',
      saleDate: '2026-11-30',
      arrivalDate: '2026-12-02',
      patientName: 'Ana',
      phone: '573001112233',
      lensType: 'Monofocal',
      price: 150000,
      storageSlot: '4',
      status: 'READY',
    });
    expect(orden.costo).toBeNull();
    expect(orden.utilidad).toBeNull();
    expect(orden.precio).toBe(150000);
  });
});
