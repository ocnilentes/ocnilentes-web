import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  TestRequest,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PanelUser } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';
import { PanelCitas } from './panel-citas';

const LOOKUP = '/api/v1/panel/patients/lookup';
const APPOINTMENTS = '/api/v1/panel/appointments';
const ANA = { found: true, patientName: 'Ana Pérez', phone: '573001234567' };
const LUIS = { found: true, patientName: 'Luis Gómez', phone: '573119998877' };
const NOBODY = { found: false, patientName: null, phone: null };
/** Cita guardada a las 08:20. */
const SAVED = {
  id: 'c1',
  date: '2026-12-21',
  time: '08:20',
  office: 'A',
  patientName: 'Marta Ruiz',
  documentNumber: '52000111',
  phone: '573205554433',
  notes: null,
  attendance: null,
};

describe('PanelCitas · paciente por cédula', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PanelCitas>;
  let root: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    // Lunes, 9:00 en Bogotá.
    vi.setSystemTime(new Date('2026-12-21T14:00:00Z'));
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  function setup(usuario: Partial<PanelUser> = {}, serverDown = false): void {
    TestBed.configureTestingModule({
      imports: [PanelCitas],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({
      token: 't',
      usuario: { id: 'r1', nombre: 'Recepción', rol: 'RECEPCION', ...usuario },
    });
    fixture = TestBed.createComponent(PanelCitas);
    root = fixture.nativeElement as HTMLElement;
    answerLoad([SAVED], serverDown);
  }

  function answerLoad(citas: unknown[] = [], serverDown = false): void {
    const failure = { status: 503, statusText: 'Down' };
    const blocks = http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks');
    const exceptions = http.expectOne((r) => r.url === '/api/v1/panel/schedule-exceptions');
    const list = http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'GET');
    if (serverDown) {
      blocks.flush(null, failure);
      exceptions.flush(null, failure);
      list.flush(null, failure);
    } else {
      blocks.flush([]);
      exceptions.flush([]);
      list.flush(citas);
    }
    fixture.detectChanges();
  }

  function field(name: string, hora = '08:00'): HTMLInputElement {
    return root.querySelector(`input[aria-label="${name} ${hora}"]`) as HTMLInputElement;
  }

  function type(name: string, value: string, hora = '08:00'): void {
    const input = field(name, hora);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function blur(hora = '08:00'): void {
    field('Cédula', hora).dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function wait(ms = 600): void {
    vi.advanceTimersByTime(ms);
    fixture.detectChanges();
  }

  function answer(body: object | number, request: TestRequest = http.expectOne(LOOKUP)): void {
    if (typeof body === 'number') {
      request.flush({ code: 'X' }, { status: body, statusText: 'Error' });
    } else {
      request.flush(body);
    }
    fixture.detectChanges();
  }

  const cell = (hora = '08:00') => field('Cédula', hora).closest('td')!;
  const notice = (hora = '08:00') =>
    cell(hora).querySelector('[aria-live="polite"]')!.textContent!.trim();
  const useButton = () => cell().querySelector('button');
  const row = (hora = '08:00') => [field('Nombre', hora).value, field('Teléfono', hora).value];

  function button(text: string, hora = '08:00'): HTMLButtonElement {
    const buttons = Array.from(field('Cédula', hora).closest('tr')!.querySelectorAll('button'));
    return buttons.find((item) => item.textContent?.trim() === text)!;
  }

  it('searches 600 ms after the last key and fills the row without saving it', () => {
    setup();
    type('Cédula', '101234567');
    wait(599);
    type('Cédula', '1012 345 678');
    wait(599);
    http.expectNone(LOOKUP);
    expect(notice()).toBe('');
    wait(1);
    expect(notice()).toBe('Buscando…');
    const request = http.expectOne(LOOKUP);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ documentNumber: '1012345678' });
    answer(ANA, request);
    expect(row()).toEqual(['Ana Pérez', '3001234567']);
    expect(notice()).toBe('✓ Paciente registrado · confirma el celular');
    expect(useButton()).toBeNull();
    expect(field('Nombre').classList).toContain('autocompletado');
    http.expectNone(APPOINTMENTS);
    expect(JSON.stringify([{ ...sessionStorage }, { ...localStorage }])).not.toMatch(
      /1012345678|Ana/,
    );
  });

  it('changes nothing until 300 ms after the blur, so a click under way is not lost', () => {
    setup();
    type('Cédula', '1012345678');
    blur();
    wait(299);
    expect(notice()).toBe('');
    http.expectNone(LOOKUP);
    wait(1);
    expect(notice()).toBe('Buscando…');
    answer(ANA);
  });

  it('does not make the pause longer when the blur comes near its end', () => {
    setup();
    type('Cédula', '1012345678');
    wait(500);
    blur();
    wait(100);
    answer(ANA);
    wait(2000);
    http.expectNone(LOOKUP);
  });

  it('does not search when the row is saved right after the blur', () => {
    setup();
    type('Nombre', 'Ana');
    type('Teléfono', '3001234567');
    type('Cédula', '1012345678');
    blur();
    button('Guardar').click();
    wait(2000);
    http.expectNone(LOOKUP);
    http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'POST').flush({});
    answerLoad();
  });

  it('never searches twice for the same document', () => {
    setup();
    type('Cédula', '1012345678');
    blur();
    wait(300);
    const request = http.expectOne(LOOKUP);
    wait(2000);
    blur();
    http.expectNone(LOOKUP);
    answer(ANA, request);
    type('Cédula', '1012345678 ');
    blur();
    wait();
    http.expectNone(LOOKUP);
    expect(notice()).toBe('✓ Paciente registrado · confirma el celular');
  });

  it('does not search an invalid document nor the one already saved', () => {
    setup();
    for (const cedula of ['12345', '12345678901', '1.012.345', 'abcdefg', '']) {
      type('Cédula', cedula);
      blur();
      wait();
    }
    type('Cédula', '5200011', '08:20');
    type('Cédula', '52000111', '08:20');
    blur('08:20');
    wait();
    http.expectNone(LOOKUP);
    expect(row('08:20')).toEqual(['Marta Ruiz', '3205554433']);
  });

  it('cancels the previous search, so a late answer never fills the row', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    const late = http.expectOne(LOOKUP);
    type('Cédula', '1012345679');
    expect(late.cancelled).toBe(true);
    expect(notice()).toBe('');
    wait();
    answer(LUIS);
    expect(row()).toEqual(['Luis Gómez', '3119998877']);
  });

  it('keeps every row independent', () => {
    setup();
    type('Cédula', '1012345678');
    type('Cédula', '1099999999', '08:40');
    wait();
    const [first, second] = http.match(LOOKUP);
    answer(LUIS, second);
    expect(notice()).toBe('Buscando…');
    expect(row()).toEqual(['', '']);
    expect(row('08:40')).toEqual(['Luis Gómez', '3119998877']);
    answer(ANA, first);
    expect(row()).toEqual(['Ana Pérez', '3001234567']);
  });

  it('does not overwrite what was written, even during the search', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    type('Nombre', 'Pedro');
    answer(ANA);
    // Tampoco llena el teléfono: la fila quedaría con datos de dos personas.
    expect(row()).toEqual(['Pedro', '']);
    expect(notice()).toBe('✓ Registrado como Ana Pérez');
    expect(useButton()).not.toBeNull();
  });

  it('fills the empty fields when what is written matches the patient', () => {
    setup();
    type('Nombre', 'ana perez');
    type('Cédula', '1012345678');
    wait();
    answer(ANA);
    expect(row()).toEqual(['ana perez', '3001234567']);
    expect(notice()).toBe('✓ Paciente registrado · confirma el celular');
  });

  it('does not ask to confirm a phone written by hand', () => {
    setup();
    type('Teléfono', '300 123 4567');
    type('Cédula', '1012345678');
    wait();
    answer(ANA);
    expect(row()).toEqual(['Ana Pérez', '300 123 4567']);
    expect(notice()).toBe('✓ Paciente registrado');
  });

  it('asks to confirm the kept phone when «Usar datos» brings none', () => {
    setup();
    type('Cédula', '1012345678', '08:20');
    wait();
    answer({ ...ANA, phone: null });
    expect(notice('08:20')).toBe('✓ Registrado como Ana Pérez');
    button('Usar datos', '08:20').click();
    fixture.detectChanges();
    expect(row('08:20')).toEqual(['Ana Pérez', '3205554433']);
    expect(notice('08:20')).toBe('✓ Paciente registrado · falta confirmar el celular');
    type('Observación', 'Control', '08:20');
    expect(notice('08:20')).toContain('falta confirmar el celular');
    type('Teléfono', '3001234567', '08:20');
    expect(notice('08:20')).toBe('✓ Paciente registrado');
  });

  it('cannot save a corrected document with the autofill of the previous one', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    answer(ANA);
    type('Cédula', '1012345679');
    const tryToSave = () => {
      button('Guardar').click();
      fixture.detectChanges();
      http.expectNone((r) => r.url === APPOINTMENTS);
      expect(root.querySelector('.row-error')?.textContent).toContain('Escribe nombre');
    };
    // En la pausa y con la petición en curso.
    tryToSave();
    wait();
    expect(notice()).toBe('Buscando…');
    tryToSave();
    answer(LUIS);
    expect(row()).toEqual(['Luis Gómez', '3119998877']);
    expect(root.querySelector('.row-error')).toBeNull();
  });

  it('does not delete a saved appointment when only the document is emptied', () => {
    setup();
    type('Cédula', '1012345678', '08:20');
    wait();
    answer(ANA);
    button('Usar datos', '08:20').click();
    fixture.detectChanges();
    type('Cédula', '101234567', '08:20');
    type('Cédula', '', '08:20');
    expect(row('08:20')).toEqual(['Marta Ruiz', '3205554433']);
    button('Guardar', '08:20').click();
    http.expectNone((r) => r.method === 'DELETE');
  });

  it('replaces name and phone with «Usar datos»', () => {
    setup();
    document.body.append(root);
    type('Nombre', 'Pedro');
    type('Teléfono', '3110000000');
    type('Cédula', '1012345678');
    wait();
    answer(ANA);
    expect(row()).toEqual(['Pedro', '3110000000']);
    useButton()!.click();
    fixture.detectChanges();
    expect(row()).toEqual(['Ana Pérez', '3001234567']);
    expect(notice()).toBe('✓ Paciente registrado · confirma el celular');
    expect(useButton()).toBeNull();
    expect(document.activeElement).toBe(field('Nombre'));
  });

  it('when the document is corrected, clears only the untouched autofill and searches again', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    answer(ANA);
    type('Teléfono', '3007654321');
    type('Cédula', '1012345679');
    expect(row()).toEqual(['', '3007654321']);
    expect(notice()).toBe('');
    wait();
    answer(NOBODY);
    expect(row()).toEqual(['', '3007654321']);
    expect(notice()).toBe('Paciente nuevo');
  });

  it('gives back the saved data when the document returns to the saved one', () => {
    setup();
    type('Cédula', '1012345678', '08:20');
    wait();
    answer(ANA);
    button('Usar datos', '08:20').click();
    fixture.detectChanges();
    type('Cédula', '52000111', '08:20');
    wait();
    expect(row('08:20')).toEqual(['Marta Ruiz', '3205554433']);
    expect(button('Guardar', '08:20').disabled).toBe(true);
  });

  it('says when the phone is missing', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    answer({ ...ANA, phone: null });
    expect(row()).toEqual(['Ana Pérez', '']);
    expect(notice()).toBe('✓ Paciente registrado · falta el celular');
  });

  it.each([422, 429, 403, 500])(
    'does not block the row when the search fails with %i',
    (status) => {
      setup();
      type('Cédula', '1012345678');
      wait();
      answer(status);
      expect(notice()).toBe('No pudimos buscar, escribe los datos');
      type('Nombre', 'Ana');
      type('Teléfono', '3001234567');
      button('Guardar').click();
      fixture.detectChanges();
      expect(notice()).toBe('');
      http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'POST').flush({});
      answerLoad();
    },
  );

  it('cancels the search when saving', () => {
    setup();
    type('Nombre', 'Ana');
    type('Teléfono', '3001234567');
    type('Cédula', '1012345678');
    wait();
    const search = http.expectOne(LOOKUP);
    button('Guardar').click();
    expect(search.cancelled).toBe(true);
    http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'POST').flush({});
    answerLoad();
  });

  it('cancels paused and running searches when the date or the office changes', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    const running = http.expectOne(LOOKUP);
    type('Cédula', '1099999999', '08:40');
    const date = root.querySelector('input[type="date"]') as HTMLInputElement;
    date.value = '2026-12-22';
    date.dispatchEvent(new Event('change'));
    expect(running.cancelled).toBe(true);
    answerLoad();
    wait();
    http.expectNone(LOOKUP);
    expect(row()).toEqual(['', '']);

    type('Cédula', '1012345678', '09:00');
    const office = root.querySelector('select') as HTMLSelectElement;
    office.value = 'B';
    office.dispatchEvent(new Event('change'));
    answerLoad();
    wait();
    http.expectNone(LOOKUP);
  });

  it('drops the searches of a row that an overlapped load restores', () => {
    setup();
    const date = root.querySelector('input[type="date"]') as HTMLInputElement;
    for (const day of ['2026-12-22', '2026-12-23']) {
      date.value = day;
      date.dispatchEvent(new Event('change'));
    }
    http.match((r) => r.url === '/api/v1/panel/schedule-blocks').forEach((r) => r.flush([]));
    http.match((r) => r.url === '/api/v1/panel/schedule-exceptions').forEach((r) => r.flush([]));
    const [first, second] = http.match((r) => r.url === APPOINTMENTS);
    // La primera respuesta muestra la grilla mientras la segunda sigue en camino.
    answer([], first);
    type('Cédula', '1012345678', '08:20');
    wait();
    const running = http.expectOne(LOOKUP);
    type('Cédula', '1099999999', '08:40');
    answer([{ ...SAVED, date: '2026-12-23' }], second);
    expect(field('Cédula', '08:20').value).toBe('52000111');
    if (!running.cancelled) {
      answer(ANA, running);
    }
    expect(notice('08:20')).toBe('');
    expect(button('Usar datos', '08:20')).toBeUndefined();
    expect(row('08:20')).toEqual(['Marta Ruiz', '3205554433']);
    wait();
    http.expectNone(LOOKUP);
  });

  it('does not send a paused search after the session is lost', () => {
    setup();
    type('Cédula', '1012345678');
    TestBed.inject(SessionStore).clear();
    vi.advanceTimersByTime(600);
    http.expectNone(LOOKUP);
  });

  it('cancels the searches when the component is destroyed', () => {
    setup();
    type('Cédula', '1012345678');
    wait();
    type('Cédula', '1099999999', '08:40');
    const running = http.expectOne(LOOKUP);
    fixture.destroy();
    expect(running.cancelled).toBe(true);
    vi.advanceTimersByTime(600);
    http.expectNone(LOOKUP);
  });

  it('never searches in example mode', () => {
    setup({}, true);
    type('Cédula', '1012345678');
    blur();
    wait();
    http.expectNone(LOOKUP);
    expect(notice()).toBe('');
  });

  it('shows the doctor the document before the name, without searching', () => {
    setup({ rol: 'DOCTOR', consultorio: 'A' });
    const headers = Array.from(root.querySelectorAll('th')).map((th) => th.textContent?.trim());
    expect(headers.slice(0, 4)).toEqual(['Hora', 'Cédula', 'Nombre', 'Teléfono']);
    const saved = Array.from(root.querySelectorAll('tbody tr')).find((tr) =>
      tr.textContent?.includes('08:20'),
    )!;
    const cells = Array.from(saved.querySelectorAll('td')).map((td) => td.textContent?.trim());
    expect(cells.slice(0, 4)).toEqual(['08:20', '52000111', 'Marta Ruiz', '3205554433']);
    expect(root.querySelector('td input')).toBeNull();
    expect(root.querySelector('[aria-live]')).toBeNull();
    wait();
    http.expectNone(LOOKUP);
  });
});
