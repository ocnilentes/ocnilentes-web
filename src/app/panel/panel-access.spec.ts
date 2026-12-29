import {
  addIsoDays,
  appointmentRange,
  assignableRoles,
  bogotaToday,
  canEditAppointments,
  canEditBlocks,
  canManageRole,
  canOpen,
  cleanPhone,
  createOrderPayload,
  formatMiles,
  orderIssuesSummary,
  orderNumberSuggestion,
  orderSheetIssues,
  modulesFor,
  ordersForDay,
  pastOrderDays,
  type OrderFormValue,
  validOrderPhone,
} from './panel-access';
import { DEMO_PAST_ORDERS } from './demo-orders';

describe('cleanPhone', () => {
  it('drops spaces and signs, keeps a leading plus and leaves WhatsApp ids alone', () => {
    expect(cleanPhone(' 316 335-2694 ')).toBe('3163352694');
    expect(cleanPhone('(316) 335.2694')).toBe('3163352694');
    expect(cleanPhone('+1 305 555 0123')).toBe('+13055550123');
    // El caso del 14/12/2026: el número pegado dos veces con espacios en medio.
    expect(cleanPhone(`3163352694${' '.repeat(300)}3163352694`)).toBe('31633526943163352694');
    expect(cleanPhone(' lid:12345 ')).toBe('lid:12345');
    expect(cleanPhone('   ')).toBe('');
  });
});

describe('orderNumberSuggestion', () => {
  const known = ['OC-0112', 'OC-0113', 'OC-0115', 'oc-0116'];

  it('suggests the usual separator when the rest of the sheet agrees', () => {
    expect(orderNumberSuggestion('OC.0114', known)).toBe('OC-0114');
    expect(orderNumberSuggestion(' oc 0114 ', known)).toBe('OC-0114');
    expect(orderNumberSuggestion('OC0114', known)).toBe('OC-0114');
  });

  it('stays quiet when the number already fits, has other letters or there is no habit yet', () => {
    expect(orderNumberSuggestion('OC-0114', known)).toBeNull();
    expect(orderNumberSuggestion('LAB.12', known)).toBeNull();
    expect(orderNumberSuggestion('OC.0114', ['OC-0112'])).toBeNull();
    expect(orderNumberSuggestion('OC.0114', ['OC-1', 'OC-2', 'OC-3', 'OC 4'])).toBe('OC-0114');
    expect(orderNumberSuggestion('OC.0114', ['OC-1', 'OC-2', 'OC.3', 'OC.4'])).toBeNull();
    expect(orderNumberSuggestion('12345', known)).toBeNull();
  });
});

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

  const today = '2026-12-14';

  it('accepts complete rows without slot, sold today, and ignores blank ones', () => {
    expect(orderSheetIssues([row('1', { fechaVenta: today }), { key: '2', ...blank }, row('3')], { today })).toEqual([]);
  });

  it('names the row number, the order and every missing field', () => {
    const issues = orderSheetIssues(
      [row('1', { fechaVenta: '', telefono: ' ' }), { key: '2', ...blank, casilla: '4' }, { key: '3', ...blank, fechaIncompleta: true }],
      { today, firstRow: 9 },
    );
    const todo = 'el número de orden, el laboratorio, la fecha de venta, el paciente, el teléfono, el tipo de lente y el precio';
    expect(issues.map((issue) => issue.message)).toEqual([
      'Fila 9 (orden OC-1): faltan la fecha de venta y el teléfono.',
      `Fila 10: faltan ${todo}.`,
      `Fila 11: faltan ${todo}.`,
    ]);
    expect(issues[0].fields).toEqual(['fechaVenta', 'telefono']);
    expect(orderIssuesSummary(issues)).toBe(
      'Fila 9 (orden OC-1): faltan la fecha de venta y el teléfono. También revisa las filas 10 y 11.',
    );
    expect(orderIssuesSummary(issues.slice(0, 2))).toContain('También revisa la fila 10.');
    expect(orderIssuesSummary([])).toBe('');
  });

  it('rejects future sales, invalid phones and prices that are not whole pesos', () => {
    const issues = orderSheetIssues(
      [row('1', { fechaVenta: '2026-12-15' }), row('2', { telefono: '6012345678' }), row('3', { precio: '12.5' })],
      { today },
    );
    expect(issues.map((issue) => issue.fields)).toEqual([['fechaVenta'], ['telefono'], ['precio']]);
    expect(issues[0].message).toBe('Fila 1 (orden OC-1): la fecha de venta no puede ser futura.');
    expect(issues[1].message).toBe(
      'Fila 2 (orden OC-2): el teléfono no empieza por 3: un celular tiene 10 y empieza por 3, o lleva el indicativo del país.',
    );
  });

  it('says how many digits a wrong phone has', () => {
    const [issue] = orderSheetIssues([row('93', { telefono: '31633526943163352694' })], { today, firstRow: 34 });
    expect(issue.message).toBe(
      'Fila 34 (orden OC-93): el teléfono tiene 20 dígitos: un celular tiene 10 y empieza por 3, o lleva el indicativo del país.',
    );
  });

  it('accepts the same phones as Agendify', () => {
    for (const phone of ['3001112233', '300 111-2233', '+57 300 111 2233', '+1 305 555 0123', '+593 99 555 0123']) {
      expect(validOrderPhone(phone), phone).toBe(true);
    }
    for (const phone of ['', '300111223', '6012345678', '12345678901234', 'lid 3001112233']) {
      expect(validOrderPhone(phone), phone).toBe(false);
    }
  });

  it('marks the repeated row, ignoring case and spaces', () => {
    const issues = orderSheetIssues([row('1'), row('2', { numeroOrden: ' oc-1 ' }), row('3')], {
      today,
      registered: ['Oc-3'],
    });
    expect(issues.map(({ key, duplicate }) => [key, duplicate])).toEqual([['2', 'HOJA'], ['3', 'REGISTRADA']]);
    expect(issues[0].message).toBe('Fila 2 (orden oc-1): ya la escribiste en esta hoja.');
    expect(issues[1].message).toBe('Fila 3 (orden OC-3): ya está registrada en las órdenes de hoy.');
  });

  it('asks a delivered row for the slot of an active seller, only when the sellers are known', () => {
    const entregada = (key: string, casilla: string) => ({ ...row(key, { casilla }), estado: 'ENTREGADA' as const });
    const rows = [entregada('1', ''), entregada('2', '5'), entregada('3', 'a4'), row('4', { casilla: '5' })];
    expect(orderSheetIssues(rows, { today, activeSlots: ['4', 'A4'] }).map((issue) => issue.message)).toEqual([
      'Fila 1 (orden OC-1): falta la casilla para guardarla como entregada.',
      'Fila 2 (orden OC-2): la casilla 5 no es de un vendedor activo.',
    ]);
    // Sin la lista de vendedores solo se exige que tenga casilla: el servidor la valida.
    expect(orderSheetIssues(rows, { today }).map((issue) => [issue.key, issue.fields])).toEqual([['1', ['casilla']]]);
    // Elegir Entregada en una fila vacía no la empieza.
    expect(orderSheetIssues([{ key: '9', ...blank, estado: 'ENTREGADA' }], { today })).toEqual([]);
  });
});

describe('panel access', () => {
  it('lands every role on its own modules', () => {
    expect(modulesFor('SUPER_ADMIN').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'horarios', 'ordenes', 'usuarios', 'vendedores', 'reportes']);
    expect(modulesFor('ADMIN').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'horarios', 'ordenes', 'usuarios', 'vendedores', 'reportes']);
    expect(modulesFor('ADMIN').at(-1)?.children?.map((child) => child.path)).toEqual([
      'reportes/comisiones',
      'reportes/asistencia',
    ]);
    expect(modulesFor('RECEPCION').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'horarios']);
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
    expect(canOpen('ADMIN', 'reportes')).toBe(true);
    expect(canOpen('ADMIN', 'reportes/comisiones')).toBe(true);
    expect(canOpen('SUPER_ADMIN', 'vendedores')).toBe(true);
    expect(canOpen('GESTOR_ORDENES', 'reportes/comisiones')).toBe(false);
    expect(canOpen('GESTOR_ORDENES', 'vendedores')).toBe(false);
    expect(canOpen('ADMIN', 'reportes/asistencia')).toBe(true);
    expect(canOpen('DOCTOR', 'reportes/asistencia')).toBe(false);
    expect(canOpen('RECEPCION', 'reportes')).toBe(false);
    expect(canOpen('SIN_ACCESO', 'citas')).toBe(false);
    expect(modulesFor('DOCTOR').map((module) => module.path)).toEqual(['citas', 'bloqueos', 'horarios']);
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
