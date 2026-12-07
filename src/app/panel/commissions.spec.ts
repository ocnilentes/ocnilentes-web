import { parseRate, payWeekStart } from './panel-access';
import { commissionReportFromWire, sellerFromWire, sellerUpdateToWire } from './panel-wire';

describe('comisiones · semana de pago y porcentaje', () => {
  it('starts the pay week on the Saturday on or before the day', () => {
    // 28/11/2026 es sábado y 4/12/2026 viernes.
    expect(payWeekStart('2026-11-28')).toBe('2026-11-28');
    expect(payWeekStart('2026-11-29')).toBe('2026-11-28');
    expect(payWeekStart('2026-12-02')).toBe('2026-11-28');
    expect(payWeekStart('2026-12-04')).toBe('2026-11-28');
    expect(payWeekStart('2026-12-05')).toBe('2026-12-05');
    expect(payWeekStart('2027-01-01')).toBe('2026-12-26');
  });

  it('accepts the rates the server accepts', () => {
    expect(parseRate('3')).toBe(3);
    expect(parseRate(' 2,5 ')).toBe(2.5);
    expect(parseRate('2.75')).toBe(2.75);
    expect(parseRate('100')).toBe(100);
    expect(parseRate('0')).toBeNull();
    expect(parseRate('100.01')).toBeNull();
    expect(parseRate('3.125')).toBeNull();
    expect(parseRate('-1')).toBeNull();
    expect(parseRate('tres')).toBeNull();
    expect(parseRate('')).toBeNull();
  });
});

describe('panel-wire · vendedores y comisiones', () => {
  it('maps sellers both ways, sending only the changed fields', () => {
    expect(sellerFromWire({ id: 's-1', name: 'Carlos', storageSlot: '4', active: true })).toEqual({
      id: 's-1',
      nombre: 'Carlos',
      casilla: '4',
      activo: true,
    });
    expect(sellerUpdateToWire({ activo: false })).toEqual({ active: false });
    expect(sellerUpdateToWire({ nombre: 'Carlos R', casilla: '7' })).toEqual({ name: 'Carlos R', storageSlot: '7' });
  });

  it('maps the commission report, including the unassigned row', () => {
    const item = {
      orderId: 'o-1',
      orderNumber: 'OC-7',
      patientName: 'Ana',
      lensType: 'Monofocal',
      storageSlot: null,
      price: 100000,
      deliveredAt: '2026-12-01T15:00:00Z',
      commission: 3000,
    };
    const report = commissionReportFromWire({
      weekStart: '2026-11-28',
      weekEnd: '2026-12-04',
      rate: 3,
      totals: { orders: 2, sales: 200000, commission: 6000 },
      sellers: [
        { sellerId: 's-1', name: 'Carlos', storageSlot: '4', orders: 1, sales: 100000, commission: 3000, items: [item] },
      ],
      unassigned: { sellerId: null, name: null, storageSlot: null, orders: 1, sales: 100000, commission: 3000, items: [item] },
    });

    expect(report.semanaInicio).toBe('2026-11-28');
    expect(report.porcentaje).toBe(3);
    expect(report.totales).toEqual({ ordenes: 2, ventas: 200000, comision: 6000 });
    expect(report.vendedores[0].nombre).toBe('Carlos');
    expect(report.vendedores[0].items[0]).toEqual({
      ordenId: 'o-1',
      numeroOrden: 'OC-7',
      nombrePaciente: 'Ana',
      tipoLente: 'Monofocal',
      casilla: '',
      precio: 100000,
      entregadaEn: '2026-12-01T15:00:00Z',
      comision: 3000,
    });
    expect(report.sinAsignar?.vendedorId).toBeNull();
  });
});
