import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { addIsoDays, bogotaToday, payWeekStart } from '../../../panel/panel-access';
import { PanelComisiones } from './panel-comisiones';

// Forma en inglés que devuelve Agendify (docs/PANEL-API-CONTRACT.md, sección Reports).
const item = (orderNumber: string, price: number, commission: number) => ({
  orderId: `id-${orderNumber}`,
  orderNumber,
  patientName: 'Ana Pérez',
  lensType: 'Monofocal',
  storageSlot: '4',
  price,
  deliveredAt: '2026-12-01T15:00:00Z',
  commission,
});

const report = (weekStart: string, rate = 3) => ({
  weekStart,
  weekEnd: addIsoDays(weekStart, 6),
  rate,
  totals: { orders: 3, sales: 350000, commission: 10500 },
  sellers: [
    {
      sellerId: 's-1',
      name: 'Carlos',
      storageSlot: '4',
      orders: 2,
      sales: 250000,
      commission: 7500,
      items: [item('OC-1', 100000, 3000), item('OC-2', 150000, 4500)],
    },
  ],
  unassigned: {
    sellerId: null,
    name: null,
    storageSlot: null,
    orders: 1,
    sales: 100000,
    commission: 3000,
    items: [item('OC-3', 100000, 3000)],
  },
});

describe('PanelComisiones', () => {
  let http: HttpTestingController;
  const thisWeek = payWeekStart(bogotaToday());

  afterEach(() => {
    http.verify();
    document.body.innerHTML = '';
  });

  function setup() {
    TestBed.configureTestingModule({
      imports: [PanelComisiones],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelComisiones);
    document.body.appendChild(fixture.nativeElement);
    const root = fixture.nativeElement as HTMLElement;
    const render = () => fixture.detectChanges();
    const expectReport = () => http.expectOne((r) => r.url === '/api/v1/panel/reports/commissions');
    const button = (label: string) =>
      Array.from(root.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
      ) as HTMLButtonElement;
    return { fixture, root, render, expectReport, button };
  }

  it('loads this week at 3 % and shows totals, sellers and the unassigned row', () => {
    const { root, render, expectReport, button } = setup();
    const request = expectReport();
    expect(request.request.params.get('weekOf')).toBe(thisWeek);
    expect(request.request.params.get('rate')).toBe('3');
    request.flush(report(thisWeek));
    render();

    expect(root.querySelector('.totals')?.textContent).toContain('Comisión total (3 %)');
    expect(root.querySelector('tr[data-seller="s-1"]')?.textContent).toContain('Carlos');
    expect(root.querySelector('tr[data-seller="sin-asignar"]')?.textContent).toContain('Sin asignar');
    expect(button('Semana siguiente').disabled).toBe(true);

    // El detalle de órdenes se despliega por vendedor.
    expect(root.querySelector('.detail')).toBeNull();
    (root.querySelector('tr[data-seller="s-1"] button') as HTMLButtonElement).click();
    render();
    expect(root.querySelectorAll('.detail .items tbody tr').length).toBe(2);
    expect(root.querySelector('.detail')?.textContent).toContain('OC-2');
  });

  it('moves to the previous week and back', () => {
    const { render, expectReport, button } = setup();
    expectReport().flush(report(thisWeek));
    render();

    button('Semana anterior').click();
    const previous = expectReport();
    expect(previous.request.params.get('weekOf')).toBe(addIsoDays(thisWeek, -7));
    previous.flush(report(addIsoDays(thisWeek, -7)));
    render();
    expect(button('Semana siguiente').disabled).toBe(false);

    button('Semana siguiente').click();
    expect(expectReport().request.params.get('weekOf')).toBe(thisWeek);
  });

  it('recalculates with another rate and rejects an invalid one without calling the server', () => {
    const { root, render, expectReport, button } = setup();
    expectReport().flush(report(thisWeek));
    render();
    const rate = root.querySelector('input[name="porcentaje"]') as HTMLInputElement;

    rate.value = '0';
    rate.dispatchEvent(new Event('input'));
    button('Calcular').click();
    render();
    http.expectNone((r) => r.url === '/api/v1/panel/reports/commissions');
    expect(root.querySelector('#rate-error')?.textContent).toContain('mayor que 0');

    rate.value = '2,5';
    rate.dispatchEvent(new Event('input'));
    button('Calcular').click();
    render();
    const request = expectReport();
    expect(request.request.params.get('rate')).toBe('2.5');
    request.flush(report(thisWeek, 2.5));
    render();
    expect(root.querySelector('.totals')?.textContent).toContain('(2,5 %)');
    expect(button('Volver a 3 %')).toBeTruthy();
  });
});
