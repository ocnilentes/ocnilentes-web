import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { agendaRows } from '../../../panel/appointment-schedule';
import { addIsoDays, bogotaToday } from '../../../panel/panel-access';
import { SessionStore } from '../../../panel/session.store';
import { PanelCitas } from './panel-citas';

describe('PanelCitas · bloqueos de agenda', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  /** Primer día con agenda en el consultorio A desde hoy (salta el domingo). */
  function workingDay(): string {
    let day = bogotaToday();
    while (agendaRows('A', day).length === 0) {
      day = addIsoDays(day, 1);
    }
    return day;
  }

  function setup(blocks: unknown[] | 'error', exceptions: object[] | 'error' = [], citas: object[] = []) {
    TestBed.configureTestingModule({
      imports: [PanelCitas],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({ token: 't', usuario: { id: 'r1', nombre: 'Recepción', rol: 'RECEPCION' } });
    const fixture = TestBed.createComponent(PanelCitas);
    const today = bogotaToday();
    // Las pruebas corren el día que sea: si hoy es domingo no hay filas, así que se elige un día hábil.
    const day = workingDay();
    if (day !== today) {
      http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks').flush([]);
      http.expectOne((r) => r.url === '/api/v1/panel/schedule-exceptions').flush([]);
      http.expectOne((r) => r.url === '/api/v1/panel/appointments').flush([]);
      const input = (fixture.nativeElement as HTMLElement).querySelector('input[type="date"]') as HTMLInputElement;
      fixture.detectChanges();
      input.value = day;
      input.dispatchEvent(new Event('change'));
    }
    const blockRequest = http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks');
    expect(blockRequest.request.params.get('from')).toBe(day);
    if (blocks === 'error') {
      blockRequest.flush({ code: 'INTERNAL_ERROR' }, { status: 500, statusText: 'Error' });
    } else {
      blockRequest.flush(blocks.map((block) => ({ ...(block as object), date: day })));
    }
    const exceptionRequest = http.expectOne((r) => r.url === '/api/v1/panel/schedule-exceptions');
    expect(exceptionRequest.request.params.get('from')).toBe(day);
    if (exceptions === 'error') {
      exceptionRequest.flush({ code: 'INTERNAL_ERROR' }, { status: 500, statusText: 'Error' });
    } else {
      exceptionRequest.flush(exceptions.map((item) => ({ ...item, date: day })));
    }
    http.expectOne((r) => r.url === '/api/v1/panel/appointments').flush(citas.map((cita) => ({ ...cita, date: day })));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('marks the blocked hours and does not offer inputs there', () => {
    const root = setup([
      { id: 'b1', startTime: '08:00', endTime: '09:00', office: 'A', fullDay: false, reason: 'Reunión', createdBy: 'Ana' },
    ]);
    const blocked = Array.from(root.querySelectorAll('tr.blocked'));
    expect(blocked.map((row) => row.querySelector('.hora')?.textContent)).toEqual(['08:00', '08:20', '08:40']);
    expect(blocked[0].textContent).toContain('Bloqueado · 08:00 a 09:00 · Reunión');
    expect(blocked[0].querySelector('input')).toBeNull();
    expect(root.querySelector('input[aria-label="Nombre 09:00"]')).not.toBeNull();
  });

  it('ignores blocks for the other office', () => {
    const root = setup([{ id: 'b1', startTime: null, endTime: null, office: 'B', fullDay: true, reason: '' }]);
    expect(root.querySelectorAll('tr.blocked').length).toBe(0);
  });

  const SPECIAL = {
    id: 'e1', office: 'A', startTime: '07:00', endTime: '15:00', lunchStart: '12:00', lunchEnd: '12:40', reason: 'Cirugía',
  };
  const CITA = {
    id: 'c1', time: '07:20', office: 'A', patientName: 'Ana', documentNumber: '1000000001', phone: '573001112233',
    notes: null, attendance: null, origin: 'BOT',
  };
  const hours = (root: HTMLElement) => Array.from(root.querySelectorAll('td.hora')).map((cell) => cell.textContent);

  it('uses the special hours of the day and says so', () => {
    const root = setup([], [SPECIAL], [CITA]);
    expect(hours(root)[0]).toBe('07:00');
    expect(hours(root).at(-1)).toBe('14:40');
    expect(root.querySelectorAll('tr.lunch').length).toBe(2);
    expect(root.querySelector('.special-hours')?.textContent).toContain(
      'Horario especial: 07:00 a 15:00 · Almuerzo 12:00 a 12:40 · Cirugía',
    );
    expect((root.querySelector('input[aria-label="Nombre 07:20"]') as HTMLInputElement).value).toBe('Ana');
  });

  it('ignores the special hours of the other office', () => {
    const root = setup([], [{ ...SPECIAL, office: 'B' }]);
    expect(hours(root)[0]).toBe('08:00');
    expect(root.querySelector('.special-hours')).toBeNull();
  });

  it('never hides an appointment outside the hours it knows', () => {
    const root = setup([], 'error', [CITA]);
    expect(hours(root).slice(0, 2)).toEqual(['07:20', '08:00']);
    expect((root.querySelector('input[aria-label="Nombre 07:20"]') as HTMLInputElement).value).toBe('Ana');
  });

  it('keeps the grid working when the blocks cannot be read', () => {
    const root = setup('error');
    expect(root.querySelectorAll('tr.blocked').length).toBe(0);
    expect(root.querySelector('input[aria-label="Nombre 08:00"]')).not.toBeNull();
  });
});
