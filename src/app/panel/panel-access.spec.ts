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
  orderSheetIssues,
  modulesFor,
  ordersForDay,
  pastOrderDays,
  type OrderFormValue,
} from './panel-access';
import { DEMO_PAST_ORDERS } from './demo-orders';

describe('orderSheetIssues', () => {
  const row = (key: string, changes: Partial<OrderFormValue> = {}) => ({
    key,
    numeroOrden: `OC-${key}`,
    laboratorio: 'Lab',
    fechaVenta: '2026-11-30',
    nombrePaciente: 'Ana',
    telefono: '3001112233',
    tipoLente: 'Monofocal',
    precio: '150.000',
    casilla: '',
    ...changes,
  });
  const blank = { numeroOrden: '', laboratorio: '', fechaVenta: '', nombrePaciente: '', telefono: '', tipoLente: '', precio: '', casilla: '' };

  it('accepts complete rows without slot and ignores blank ones', () => {
    expect(orderSheetIssues([row('1'), { key: '2', ...blank }, row('3')])).toEqual([]);
  });

  it('names the order, or the new row when it has no number, and every missing field', () => {
    const issues = orderSheetIssues([
      row('1', { fechaVenta: '', telefono: ' ' }),
      { key: '2', ...blank, casilla: '4' },
      row('3', { precio: '12.5' }),
    ]);
    expect(issues.map((issue) => issue.message)).toEqual([
      'Orden OC-1: faltan la fecha de venta y el teléfono.',
      'Fila nueva 2: faltan el número de orden, el laboratorio, la fecha de venta, el paciente, el teléfono, el tipo de lente y el precio.',
      'Orden OC-3: el precio debe ser un entero en pesos.',
    ]);
    expect(issues[0].fields).toEqual(['fechaVenta', 'telefono']);
  });

  it('marks the repeated row, ignoring case and spaces', () => {
    const issues = orderSheetIssues([row('1'), row('2', { numeroOrden: ' oc-1 ' }), row('3')], ['Oc-3']);
    expect(issues.map(({ key, duplicate }) => [key, duplicate])).toEqual([['2', 'HOJA'], ['3', 'REGISTRADA']]);
    expect(issues[0].message).toBe('Orden oc-1: ya la escribiste en esta hoja.');
    expect(issues[1].message).toBe('Orden OC-3: ya está registrada en las órdenes de hoy.');
  });
});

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
        costo: null,
        precio: 150000,
        casilla: '12',
      },
    });
    expect(result).not.toHaveProperty('payload.estado');
    expect(createOrderPayload({ ...blankOrder(), precio: '12.5' })).toEqual({
      error: 'El precio debe ser un entero en pesos.',
    });
    expect(createOrderPayload({ ...blankOrder(), precio: '150.000' })).toMatchObject({
      payload: { costo: null, precio: 150000 },
    });
    expect(createOrderPayload({ ...blankOrder(), precio: '' })).toEqual({
      error: 'El precio debe ser un entero en pesos.',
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
    precio: '2',
    casilla: '',
  };
}
