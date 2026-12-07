import {
  addIsoDays,
  appointmentRange,
  assignableRoles,
  bogotaToday,
  canEditAppointments,
  canEditBlocks,
  canManageRole,
  canOpen,
  createOrderPayload,
  formatMiles,
  modulesFor,
  ordersForDay,
  pastOrderDays,
  type OrderFormValue,
} from './panel-access';
import { DEMO_PAST_ORDERS } from './demo-orders';

describe('panel access', () => {
  it('lands every role on its own modules', () => {
    expect(modulesFor('SUPER_ADMIN').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'ordenes', 'usuarios', 'vendedores', 'comisiones']);
    expect(modulesFor('ADMIN').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'ordenes', 'usuarios', 'vendedores', 'comisiones']);
    expect(modulesFor('RECEPCION').map((module) => module.path)).toEqual(['citas', 'bloqueos']);
    expect(canOpen('DOCTOR', 'bloqueos')).toBe(true);
    expect(canOpen('GESTOR_ORDENES', 'bloqueos')).toBe(false);
    expect(canEditBlocks('RECEPCION')).toBe(true);
    expect(canEditBlocks('SUPER_ADMIN')).toBe(true);
    expect(canEditBlocks('DOCTOR')).toBe(false);
    expect(modulesFor('SIN_ACCESO')).toEqual([]);
    expect(canOpen('SUPER_ADMIN', 'usuarios')).toBe(true);
    expect(canOpen('ADMIN', 'usuarios')).toBe(true);
    expect(canOpen('DOCTOR', 'usuarios')).toBe(false);
    expect(canOpen('RECEPCION', 'usuarios')).toBe(false);
    expect(canOpen('GESTOR_ORDENES', 'usuarios')).toBe(false);
    expect(canOpen('ADMIN', 'comisiones')).toBe(true);
    expect(canOpen('SUPER_ADMIN', 'vendedores')).toBe(true);
    expect(canOpen('GESTOR_ORDENES', 'comisiones')).toBe(false);
    expect(canOpen('GESTOR_ORDENES', 'vendedores')).toBe(false);
    expect(canOpen('RECEPCION', 'comisiones')).toBe(false);
    expect(canOpen('SIN_ACCESO', 'citas')).toBe(false);
    expect(modulesFor('DOCTOR').map((module) => module.path)).toEqual(['citas', 'bloqueos']);
    expect(modulesFor('GESTOR_ORDENES').map((module) => module.path)).toEqual(['ordenes']);
    expect(canOpen('DOCTOR', 'ordenes')).toBe(false);
    expect(canOpen('GESTOR_ORDENES', 'citas')).toBe(false);
  });

  it('lets SUPER_ADMIN edit appointments like ADMIN', () => {
    expect(canEditAppointments('SUPER_ADMIN')).toBe(true);
    expect(canEditAppointments('ADMIN')).toBe(true);
    expect(canEditAppointments('RECEPCION')).toBe(true);
    expect(canEditAppointments('DOCTOR')).toBe(false);
    expect(canEditAppointments('SIN_ACCESO')).toBe(false);
  });

  it('offers ADMIN only the staff roles and SUPER_ADMIN every role', () => {
    expect(assignableRoles('SUPER_ADMIN')).toEqual(['SUPER_ADMIN', 'ADMIN', 'RECEPCION', 'DOCTOR', 'GESTOR_ORDENES']);
    expect(assignableRoles('ADMIN')).toEqual(['RECEPCION', 'DOCTOR', 'GESTOR_ORDENES']);
    expect(assignableRoles('RECEPCION')).toEqual([]);
    expect(canManageRole('SUPER_ADMIN', 'ADMIN')).toBe(true);
    expect(canManageRole('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(true);
    expect(canManageRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageRole('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canManageRole('ADMIN', 'DOCTOR')).toBe(true);
    expect(canManageRole('DOCTOR', 'RECEPCION')).toBe(false);
  });

  it('uses the Bogota calendar day and a five day window', () => {
    const eveningBeforeBogotaMidnight = new Date('2026-06-01T04:30:00.000Z');
    expect(bogotaToday(eveningBeforeBogotaMidnight)).toBe('2026-05-31');
    expect(appointmentRange('hoy', eveningBeforeBogotaMidnight)).toEqual({
      from: '2026-05-31',
      to: '2026-05-31',
    });
    expect(appointmentRange('cinco', eveningBeforeBogotaMidnight)).toEqual({
      from: '2026-05-31',
      to: addIsoDays('2026-05-31', 4),
    });
  });

  it('filters one day by patient or order number', () => {
    const day = ordersForDay(DEMO_PAST_ORDERS, '2026-11-27');
    expect(day.map((order) => order.numeroOrden)).toEqual(['EJ-1001', 'EJ-1002']);
    expect(ordersForDay(DEMO_PAST_ORDERS, '2026-11-27', 'ejemplo 2').map((order) => order.numeroOrden)).toEqual([
      'EJ-1002',
    ]);
    expect(ordersForDay(DEMO_PAST_ORDERS, '2026-11-27', 'ej-1001').map((order) => order.id)).toEqual(['ej-1']);
    expect(ordersForDay(DEMO_PAST_ORDERS, '2026-11-26', 'nadie')).toEqual([]);
  });

  it('groups only past arrival days', () => {
    expect(pastOrderDays(DEMO_PAST_ORDERS, '2026-11-30').map((day) => day.fecha)).toEqual([
      '2026-11-27',
      '2026-11-26',
    ]);
  });

  it('creates an order without a status field', () => {
    const result = createOrderPayload({
      numeroOrden: '  OC-15 ',
      laboratorio: '  Laboratorio del valle  ',
      fechaVenta: '2026-11-30',
      nombrePaciente: 'Ana Pérez',
      telefono: ' 3001112233 ',
      tipoLente: 'Monofocal',
      costo: '80000',
      precio: '150000',
      casilla: '12',
    });

    expect(result).toEqual({
      payload: {
        numeroOrden: 'OC-15',
        laboratorio: 'Laboratorio del valle',
        fechaVenta: '2026-11-30',
        nombrePaciente: 'Ana Pérez',
        telefono: '3001112233',
        tipoLente: 'Monofocal',
        costo: 80000,
        precio: 150000,
        casilla: '12',
      },
    });
    expect(result).not.toHaveProperty('payload.estado');
    expect(createOrderPayload({ ...blankOrder(), costo: '12.5', precio: '10' })).toEqual({
      error: 'El costo debe ser un valor entero en pesos, o déjalo vacío.',
    });
    expect(createOrderPayload({ ...blankOrder(), costo: '80.000', precio: '150.000' })).toMatchObject({
      payload: { costo: 80000, precio: 150000 },
    });
    // El costo es opcional: vacío viaja como null; el precio sigue siendo obligatorio.
    expect(createOrderPayload({ ...blankOrder(), costo: '  ', precio: '150.000' })).toMatchObject({
      payload: { costo: null, precio: 150000 },
    });
    expect(createOrderPayload({ ...blankOrder(), costo: '', precio: '' })).toEqual({
      error: 'Escribe el precio de venta en pesos, sin decimales.',
    });
    expect(formatMiles('150000')).toBe('150.000');
    expect(formatMiles('999')).toBe('999');
    expect(formatMiles('1500')).toBe('1.500');
  });
});

function blankOrder(): OrderFormValue {
  return {
    numeroOrden: 'OC-1',
    laboratorio: 'Lab',
    fechaVenta: '2026-11-30',
    nombrePaciente: 'Ana',
    telefono: '300',
    tipoLente: 'Monofocal',
    costo: '1',
    precio: '2',
    casilla: '',
  };
}
