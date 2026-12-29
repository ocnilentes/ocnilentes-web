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

  const button = (scope: ParentNode, label: string) =>
    Array.from(scope.querySelectorAll('button')).find((item) => item.textContent?.trim() === label)!;
  const type = (root: HTMLElement, name: string, value: string) => {
    const input = root.querySelector(`input[aria-label="${name}"]`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('adds an additional at lunch and sends it marked', () => {
    const root = setup([{ id: 'b1', startTime: '18:00', endTime: '19:00', office: 'A', fullDay: false, reason: '' }]);
    button(root, '+ Adicional').click();
    TestBed.tick();
    const select = root.querySelector('select[name="horaAdicional"]') as HTMLSelectElement;
    const options = Array.from(select.options).map((option) => option.value);
    expect(options).toContain('12:20');
    expect(options).not.toContain('08:00');
    expect(options).not.toContain('18:20');
    select.value = '12:20';
    select.dispatchEvent(new Event('change'));
    button(root.querySelector('[role="dialog"]')!, 'Continuar').click();
    TestBed.tick();

    const row = root.querySelector('input[aria-label="Nombre 12:20"]')!.closest('tr')!;
    expect(row.querySelector('.extra-tag')?.textContent).toBe('Adicional');
    expect(root.querySelectorAll('tr.lunch')).toHaveLength(2);
    type(root, 'Nombre 12:20', 'Ana Perez');
    type(root, 'Teléfono 12:20', '3001112233');
    type(root, 'Cédula 12:20', '1000000001');
    TestBed.tick();
    button(row, 'Guardar').click();
    http.expectOne('/api/v1/panel/patients/lookup').flush({ found: false, patientName: null, phone: null });
    const request = http.expectOne((r) => r.url === '/api/v1/panel/appointments' && r.method === 'POST');
    expect(request.request.body).toMatchObject({ time: '12:20', office: 'A', additional: true });
    request.flush({ code: 'NOT_ADDITIONAL' }, { status: 422, statusText: 'x' });
    TestBed.tick();
    expect(root.querySelector('.row-error')?.textContent).toContain('ya es del horario');
  });

  it('keeps the other unsaved additionals after saving one', () => {
    const root = setup([]);
    for (const hora of ['06:00', '06:20']) {
      button(root, '+ Adicional').click();
      TestBed.tick();
      const select = root.querySelector('select[name="horaAdicional"]') as HTMLSelectElement;
      select.value = hora;
      select.dispatchEvent(new Event('change'));
      button(root.querySelector('[role="dialog"]')!, 'Continuar').click();
      TestBed.tick();
      type(root, `Nombre ${hora}`, `Paciente ${hora}`);
      type(root, `Teléfono ${hora}`, '3001112233');
      type(root, `Cédula ${hora}`, `10000000${hora.slice(3)}`);
      TestBed.tick();
    }
    button(root.querySelector('input[aria-label="Nombre 06:00"]')!.closest('tr')!, 'Guardar').click();
    http.expectOne('/api/v1/panel/patients/lookup').flush({ found: false, patientName: null, phone: null });
    http.expectOne((r) => r.method === 'POST').flush({ ...CITA, time: '06:00', additional: true });
    http.match((r) => r.url !== '/api/v1/panel/appointments').forEach((r) => r.flush([]));
    http
      .expectOne((r) => r.url === '/api/v1/panel/appointments')
      .flush([{ ...CITA, date: workingDay(), time: '06:00', additional: true }]);
    TestBed.tick();
    expect((root.querySelector('input[aria-label="Nombre 06:20"]') as HTMLInputElement).value).toBe('Paciente 06:20');
    expect(root.querySelectorAll('.extra-tag')).toHaveLength(2);
  });

  it('discards an additional that was not saved and tags the saved ones', () => {
    const root = setup([], [], [{ ...CITA, time: '18:00', additional: true }]);
    expect(root.querySelectorAll('.extra-tag')).toHaveLength(1);
    button(root, '+ Adicional').click();
    TestBed.tick();
    button(root.querySelector('[role="dialog"]')!, 'Continuar').click();
    TestBed.tick();
    expect(root.querySelector('input[aria-label="Nombre 06:00"]')).not.toBeNull();
    button(root, 'Descartar').click();
    TestBed.tick();
    expect(root.querySelector('input[aria-label="Nombre 06:00"]')).toBeNull();
    expect(root.querySelectorAll('.extra-tag')).toHaveLength(1);
  });
});
