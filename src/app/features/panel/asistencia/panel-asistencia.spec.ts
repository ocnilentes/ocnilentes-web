import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { shiftPeriod } from '../../../panel/attendance-report';
import { bogotaToday } from '../../../panel/panel-access';
import { PanelAsistencia } from './panel-asistencia';

const TODAY = bogotaToday();
const totals = (attended: number, unresolved = 0) => ({ attended, officeA: attended, officeB: 0, additional: 1, absent: 0, cancelled: 0, unresolved });
const visit = (id: string, patientName: string, additional = false) => ({
  id, time: '08:20', office: 'A', patientName, documentNumber: '1000000001', additional,
});
const report = (overrides: object = {}) => ({
  from: TODAY, to: TODAY, totals: totals(0), previous: null, buckets: [], hours: [], patients: [], unresolved: [], ...overrides,
});

describe('PanelAsistencia', () => {
  let http: HttpTestingController;

  afterEach(() => http.verify());

  function setup() {
    TestBed.configureTestingModule({
      imports: [PanelAsistencia],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelAsistencia);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const press = (label: string) => {
      Array.from(root.querySelectorAll('button'))
        .find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)!
        .click();
      fixture.detectChanges();
    };
    const answer = (period: string, date: string, body: object) => {
      const request = http.expectOne((r) => r.url === '/api/v1/panel/reports/attendance');
      expect(request.request.params.get('period')).toBe(period);
      expect(request.request.params.get('date')).toBe(date);
      request.flush(body);
      fixture.detectChanges();
    };
    return { fixture, root, press, answer };
  }

  it('shows who attended today and which appointments are not closed', () => {
    const { root, answer } = setup();
    answer('DAY', TODAY, report({
      totals: totals(2, 1), patients: [visit('1', 'Ana Pérez', true), visit('2', 'Luis Gómez')], unresolved: [visit('3', 'Sofía Ruiz')],
    }));
    expect(root.querySelector('.totals dd')?.textContent).toBe('2');
    const rows = root.querySelectorAll('.attendance-table tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Adicional');
    expect(rows[1].textContent).not.toContain('Adicional');
    expect(root.querySelector('.pending')?.textContent).toContain('Hay 1 cita sin cerrar.');
    expect(root.querySelector('.pending li')?.textContent).toContain('Sofía Ruiz');
  });

  it('folds the list when several appointments are not closed', () => {
    const { root, press, answer } = setup();
    answer('DAY', TODAY, report({ totals: totals(0, 2), unresolved: [visit('3', 'Sofía Ruiz'), visit('4', 'Ana Pérez')] }));
    expect(root.querySelector('.pending')?.textContent).toContain('Hay 2 citas sin cerrar.');
    expect(root.querySelector('.pending ul')).toBeNull();
    press('Ver las citas sin cerrar');
    expect(root.querySelectorAll('.pending li')).toHaveLength(2);
    press('Ocultar las citas sin cerrar');
    expect(root.querySelector('.pending ul')).toBeNull();
  });

  it('goes from the year to the month and then to the day', () => {
    const { root, press, answer } = setup();
    answer('DAY', TODAY, report());
    expect(root.textContent).toContain('no hay pacientes marcados');
    press('Año');
    answer('YEAR', TODAY, report());
    press('Anterior');
    const year = shiftPeriod('ANIO', TODAY, -1);
    const month = `${year.slice(0, 4)}-03-01`;
    const day = `${year.slice(0, 4)}-03-05`;
    answer('YEAR', year, report({ totals: totals(4), buckets: [{ from: year, totals: totals(0) }, { from: month, totals: totals(4) }] }));
    (root.querySelector(`button[data-key="${month}"]`) as HTMLButtonElement).click();
    answer('MONTH', month, report({ totals: totals(4), buckets: [{ from: day, totals: totals(4) }] }));
    (root.querySelector(`button[data-key="${day}"]`) as HTMLButtonElement).click();
    answer('DAY', day, report({ totals: totals(1), patients: [visit('1', 'Ana Pérez')] }));
    expect(root.textContent).toContain('Ana Pérez');
  });

  it('unfolds the table, a month and a day in place', () => {
    const { fixture, root, press, answer } = setup();
    answer('DAY', TODAY, report());
    press('Año');
    const month = `${TODAY.slice(0, 4)}-01-01`;
    answer('YEAR', TODAY, report({ totals: totals(4), buckets: [{ from: month, totals: totals(4) }] }));
    expect(root.querySelector('table')).toBeNull();
    const head = root.querySelector('.accordion-head button') as HTMLButtonElement;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    head.click();
    fixture.detectChanges();
    const open = (desde: string, level: number) => {
      (root.querySelectorAll(`tr[data-row="${desde}"] button`)[level] as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    open(month, 0);
    expect(root.textContent).toContain('Cargando detalle…');
    answer('MONTH', month, report({ totals: totals(4), buckets: [{ from: month, totals: totals(4) }] }));
    open(month, 1);
    answer('DAY', month, report({ totals: totals(1), patients: [visit('1', 'Ana Pérez')] }));
    expect(root.querySelector('.detail .detail')?.textContent).toContain('Ana Pérez');
    expect(root.querySelector('h2')?.textContent).toContain('Año');
    open(month, 0);
    expect(root.querySelector('.detail')).toBeNull();
  });

  it('keeps the chosen day and rejects future ones', () => {
    const { fixture, root, press, answer } = setup();
    answer('DAY', TODAY, report());
    press('Año');
    answer('YEAR', TODAY, report());
    const input = root.querySelector('input[type="date"]') as HTMLInputElement;
    const pick = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    pick('2999-01-01');
    expect(input.value).toBe(TODAY);
    const chosen = `${Number(TODAY.slice(0, 4)) - 1}-12-05`;
    pick(chosen);
    answer('YEAR', chosen, report());
    press('Día');
    answer('DAY', chosen, report());
    expect(input.value).toBe(chosen);
  });

  it('shows the rate, the comparison and the three charts', () => {
    const { root, press, answer } = setup();
    answer('DAY', TODAY, report());
    expect(root.querySelector('app-column-chart')).toBeNull();
    press('Año');
    answer('YEAR', TODAY, report());
    press('Anterior');
    const year = shiftPeriod('ANIO', TODAY, -1);
    const data = { ...totals(9), absent: 3, cancelled: 2 };
    answer('YEAR', year, report({
      totals: data, previous: { from: shiftPeriod('ANIO', year, -1), attended: 6 },
      buckets: [{ from: year, totals: data }], hours: [{ hour: 8, attended: 9 }],
    }));
    const text = root.querySelector('.totals')!.textContent;
    expect(text).toContain('75 %');
    expect(text).toContain('De 12 citas cerradas');
    expect(text).toContain('50 % más que en ');
    expect(Array.from(root.querySelectorAll('.outcome-value')).map((e) => e.textContent)).toEqual(['9', '3', '2', '0']);
    expect(root.querySelectorAll('app-column-chart')).toHaveLength(2);
    (root.querySelector(`button[data-key="${year}"]`) as HTMLButtonElement).click();
    answer('MONTH', year, report());
  });

  it('does not go past the current period and keeps only the last answer', () => {
    const { fixture, root, press } = setup();
    http.expectOne((r) => r.params.get('period') === 'DAY').flush(report());
    fixture.detectChanges();
    expect((root.querySelector('button[aria-label="Siguiente"]') as HTMLButtonElement).disabled).toBe(true);
    press('Semana');
    press('Mes');
    const week = http.expectOne((r) => r.params.get('period') === 'WEEK');
    http.expectOne((r) => r.params.get('period') === 'MONTH').flush(report({ totals: totals(7) }));
    week.flush(report({ totals: totals(3) }));
    fixture.detectChanges();
    expect(root.querySelector('.totals dd')?.textContent).toBe('7');
  });

  it('lets try again after an error', () => {
    const { fixture, root, press, answer } = setup();
    http.expectOne((r) => r.params.get('period') === 'DAY').flush({ code: 'X' }, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    press('Volver a intentar');
    answer('DAY', TODAY, report({ totals: totals(1), patients: [visit('1', 'Ana Pérez')] }));
    expect(root.textContent).toContain('Ana Pérez');
  });
});
