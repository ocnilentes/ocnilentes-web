import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { addIsoDays, bogotaToday } from '../../../panel/panel-access';
import { OpenDayRequest, OrdersOverview, searchLength } from './orders-overview';

describe('searchLength', () => {
  it('counts only letters and numbers, like the server', () => {
    expect(searchLength('ab')).toBe(2);
    expect(searchLength('oc-')).toBe(2);
    expect(searchLength('Ñá-1')).toBe(3);
    expect(searchLength('300 11')).toBe(5);
  });
});

describe('OrdersOverview · pendientes y búsqueda global', () => {
  let http: HttpTestingController;
  const today = bogotaToday();

  const orden = (id: string, arrivalDate: string, status: 'READY' | 'DELIVERED' = 'READY') => ({
    id,
    orderNumber: `OC-${id}`,
    laboratory: 'Lab',
    saleDate: arrivalDate,
    arrivalDate,
    patientName: `Paciente ${id}`,
    phone: '573001112233',
    lensType: 'Monofocal',
    price: 3000,
    storageSlot: '4',
    status,
  });

  const isSummary = (r: { url: string }) => r.url === '/api/v1/panel/orders/summary';
  const isList = (r: { url: string; method: string }) => r.url === '/api/v1/panel/orders' && r.method === 'GET';

  type Responder = (request: TestRequest) => void;

  function setup(summary: object | Responder = { pending: 63, overdue: 5, overdueDays: 7, oldestPendingArrival: '2026-12-01' }) {
    TestBed.configureTestingModule({
      imports: [OrdersOverview],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(OrdersOverview);
    const emitted: OpenDayRequest[] = [];
    fixture.componentInstance.openDay.subscribe((value) => emitted.push(value));
    fixture.detectChanges();
    const request = http.expectOne(isSummary);
    if (typeof summary === 'function') {
      (summary as Responder)(request);
    } else {
      request.flush(summary);
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const tile = (name: string) => root.querySelector(`[data-stat="${name}"]`) as HTMLButtonElement | null;
    const rows = () => Array.from(root.querySelectorAll('.results tbody tr'));
    const search = (value: string) => {
      const input = root.querySelector('input[type="search"]') as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, root, tile, rows, search, emitted };
  }

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('shows pending, overdue and the oldest arrival, highlighting overdue orders', () => {
    const { tile } = setup();
    expect(tile('pendientes')!.textContent).toContain('Pendientes por entregar');
    expect(tile('pendientes')!.textContent).toContain('63');
    expect(tile('vencidas')!.textContent).toContain('Más de 7 días');
    expect(tile('vencidas')!.textContent).toContain('5');
    expect(tile('vencidas')!.classList).toContain('is-alert');
    expect(tile('antigua')!.textContent).toMatch(/1 de dic/);
  });

  it('shows a dash and no highlight when nothing is pending', () => {
    const { tile } = setup({ pending: 0, overdue: 0, overdueDays: 7, oldestPendingArrival: null });
    expect(tile('pendientes')!.textContent).toContain('0');
    expect(tile('vencidas')!.classList).not.toContain('is-alert');
    expect(tile('antigua')!.textContent).toContain('—');
  });

  it('lists the pending orders oldest first across all dates and opens the day of one', () => {
    const { fixture, root, tile, rows, emitted } = setup();
    tile('pendientes')!.click();
    fixture.detectChanges();
    const request = http.expectOne(isList);
    expect(request.request.params.get('status')).toBe('READY');
    expect(request.request.params.get('sort')).toBe('ARRIVAL_ASC');
    expect(request.request.params.has('from')).toBe(false);
    expect(request.request.params.has('to')).toBe(false);
    expect(request.request.params.has('dateType')).toBe(false);
    request.flush([orden('1', addIsoDays(today, -10)), orden('2', today)]);
    fixture.detectChanges();
    expect(rows().length).toBe(2);
    expect(rows()[0].textContent).toContain('OC-1');
    expect(rows()[0].textContent).toContain('10 días');
    expect(rows()[1].textContent).toContain('Hoy');
    (rows()[0].querySelector('button') as HTMLButtonElement).click();
    expect(emitted).toEqual([{ fecha: addIsoDays(today, -10), numeroOrden: 'OC-1' }]);
    const close = Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Cerrar')!;
    close.click();
    fixture.detectChanges();
    expect(root.querySelector('.results')).toBeNull();
  });

  it('keeps only the orders waiting N days or more under the overdue tile', () => {
    const { fixture, tile, rows } = setup();
    tile('vencidas')!.click();
    fixture.detectChanges();
    http
      .expectOne(isList)
      .flush([orden('1', addIsoDays(today, -9)), orden('2', addIsoDays(today, -7)), orden('3', addIsoDays(today, -2))]);
    fixture.detectChanges();
    expect(rows().map((row) => row.querySelector('.numero')?.textContent)).toEqual(['OC-1', 'OC-2']);
  });

  it('searches after a pause, only from 3 letters or numbers, newest first', () => {
    vi.useFakeTimers();
    const { fixture, root, search, rows } = setup();
    search('an');
    vi.advanceTimersByTime(400);
    http.expectNone(isList);
    expect(root.textContent).toContain('Escribe al menos 3 letras o números');
    search('ana');
    vi.advanceTimersByTime(100);
    search('ana p');
    vi.advanceTimersByTime(299);
    http.expectNone(isList);
    vi.advanceTimersByTime(1);
    const request = http.expectOne(isList);
    expect(request.request.params.get('q')).toBe('ana p');
    expect(request.request.params.get('sort')).toBe('ARRIVAL_DESC');
    expect(request.request.params.has('status')).toBe(false);
    expect(request.request.params.has('from')).toBe(false);
    request.flush([orden('1', today, 'DELIVERED')]);
    fixture.detectChanges();
    expect(rows().length).toBe(1);
    expect(rows()[0].textContent).toContain('Entregada');
  });

  it('says when nothing matches and when there may be more than 50', () => {
    vi.useFakeTimers();
    const { fixture, root, search, rows } = setup();
    search('xyz');
    vi.advanceTimersByTime(300);
    http.expectOne(isList).flush([]);
    fixture.detectChanges();
    expect(root.textContent).toContain('No encontramos órdenes con «xyz»');

    search('oc-1');
    vi.advanceTimersByTime(300);
    http.expectOne(isList).flush(Array.from({ length: 50 }, (_, i) => orden(String(i), today)));
    fixture.detectChanges();
    expect(rows().length).toBe(50);
    expect(root.textContent).toContain('Mostrando las 50 más recientes; escribe algo más específico.');
  });

  it('shows the server message when the query is too short for it', () => {
    vi.useFakeTimers();
    const { fixture, root, search } = setup();
    search('a.b.c');
    vi.advanceTimersByTime(300);
    http.expectOne(isList).flush({ code: 'QUERY_TOO_SHORT' }, { status: 422, statusText: 'Unprocessable' });
    fixture.detectChanges();
    expect(root.querySelector('.results [role="alert"]')?.textContent).toContain('al menos 3 letras o números');
  });

  it('reloads the counters when the parent bumps refresh', () => {
    const { fixture, tile } = setup();
    fixture.componentRef.setInput('refresh', 1);
    fixture.detectChanges();
    http.expectOne(isSummary).flush({ pending: 62, overdue: 4, overdueDays: 7, oldestPendingArrival: '2026-12-02' });
    fixture.detectChanges();
    expect(tile('pendientes')!.textContent).toContain('62');
  });

  it('hides the tiles silently when the server is unavailable', () => {
    const { root, tile } = setup((request) => request.flush(null, { status: 502, statusText: 'Bad Gateway' }));
    expect(tile('pendientes')).toBeNull();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
