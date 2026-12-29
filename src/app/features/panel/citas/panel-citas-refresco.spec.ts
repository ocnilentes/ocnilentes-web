import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { REFRESH_MS } from '../../../panel/appointment-refresh';
import { SessionStore } from '../../../panel/session.store';
import { PanelCitas } from './panel-citas';

const APPOINTMENTS = '/api/v1/panel/appointments';
const LOOKUP = '/api/v1/panel/patients/lookup';
const NOBODY = { found: false, patientName: null, phone: null };
const MARTA = {
  id: 'c1', date: '2026-12-21', time: '08:20', office: 'A', patientName: 'Marta Ruiz',
  documentNumber: '52000111', phone: '573205554433', notes: null as string | null, attendance: null as string | null,
};
const LUIS = { ...MARTA, id: 'c2', time: '09:00', patientName: 'Luis Gómez', documentNumber: '1099999999' };
const BLOCK = { id: 'b1', date: '2026-12-21', startTime: '08:00', endTime: '08:20', office: 'A', fullDay: false, reason: 'Reunión' };

describe('PanelCitas · refresco automático', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PanelCitas>;
  let root: HTMLElement;
  let hidden: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    // Lunes, 9:00 en Bogotá.
    vi.setSystemTime(new Date('2026-12-21T14:00:00Z'));
    hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    TestBed.configureTestingModule({
      imports: [PanelCitas],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({ token: 't', usuario: { id: 'r1', nombre: 'Recepción', rol: 'RECEPCION' } });
    fixture = TestBed.createComponent(PanelCitas);
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  function answer(citas: object[] | 'down', blocks: object[] = []): void {
    const down = { status: 503, statusText: 'Down' };
    const list = http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'GET');
    const block = http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks');
    http.expectOne((r) => r.url === '/api/v1/panel/schedule-exceptions').flush([]);
    block.flush(blocks);
    if (citas === 'down') {
      list.flush(null, down);
    } else {
      list.flush(citas);
    }
    fixture.detectChanges();
  }

  function tick(citas: object[] | 'down', blocks: object[] = []): void {
    vi.advanceTimersByTime(REFRESH_MS);
    fixture.detectChanges();
    expect(root.textContent).not.toContain('Cargando citas');
    answer(citas, blocks);
  }

  const field = (name: string, hora: string) =>
    root.querySelector(`input[aria-label="${name} ${hora}"]`) as HTMLInputElement;

  function type(name: string, hora: string, value: string): void {
    const input = field(name, hora);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function click(text: string, scope: ParentNode = root): void {
    Array.from(scope.querySelectorAll('button')).find((item) => item.textContent?.trim() === text)!.click();
    fixture.detectChanges();
  }

  const row = (hora: string) => field('Nombre', hora).closest('tr')!;
  const saveButton = (hora: string) => row(hora).querySelector('.row-save') as HTMLButtonElement;
  /** Pulsa Guardar; si la fila esperaba la búsqueda de la cédula, responde que el paciente es nuevo. */
  function save(hora: string): void {
    saveButton(hora).click();
    http
      .match((r) => r.url === LOOKUP)
      .filter((request) => !request.cancelled)
      .forEach((request) => request.flush(NOBODY));
    fixture.detectChanges();
  }

  const conflict = () => root.querySelector('.row-conflict')?.textContent ?? null;

  it('shows new, changed and cancelled appointments by itself', () => {
    answer([MARTA]);
    tick([{ ...MARTA, attendance: 'LLEGO' }, LUIS]);
    expect(field('Nombre', '09:00').value).toBe('Luis Gómez');
    expect(row('08:20').className).toContain('tone-llego');
    tick([LUIS]);
    expect(field('Nombre', '08:20').value).toBe('');
    expect(conflict()).toBeNull();
  });

  it('keeps what is being written, the input and its focus', () => {
    answer([MARTA]);
    document.body.append(root);
    const input = field('Observación', '08:20');
    input.focus();
    type('Observación', '08:20', 'Trae gafas');
    type('Nombre', '08:00', 'Pedro');
    tick([MARTA, LUIS]);
    expect(field('Observación', '08:20')).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('Trae gafas');
    expect(field('Nombre', '08:00').value).toBe('Pedro');
    expect(field('Nombre', '09:00').value).toBe('Luis Gómez');
    expect(conflict()).toBeNull();
    root.remove();
  });

  it('warns when the appointment changed, and does not save until someone decides', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Trae gafas');
    const changed = { ...MARTA, attendance: 'LLEGO' };
    tick([changed]);
    expect(conflict()).toContain('Esta cita cambió');
    expect(field('Observación', '08:20').value).toBe('Trae gafas');
    expect(saveButton('08:20').disabled).toBe(true);
    tick([changed]);
    expect(conflict()).toContain('Esta cita cambió');

    click('Conservar lo mío');
    expect(conflict()).toBeNull();
    tick([changed]);
    expect(conflict()).toBeNull();
    expect(field('Observación', '08:20').value).toBe('Trae gafas');
    expect(saveButton('08:20').disabled).toBe(false);
  });

  it('shows the new one when asked', () => {
    answer([MARTA]);
    type('Nombre', '08:20', 'Marta R');
    tick([{ ...MARTA, notes: 'Control' }]);
    click('Ver la nueva');
    expect(field('Nombre', '08:20').value).toBe('Marta Ruiz');
    expect(field('Observación', '08:20').value).toBe('Control');
    expect(conflict()).toBeNull();
  });

  it('never lets a taken hour be overwritten with another patient', () => {
    answer([]);
    type('Nombre', '09:00', 'Pedro');
    tick([LUIS]);
    expect(conflict()).toContain('ya la ocupó otra cita: Luis Gómez');
    expect(conflict()).not.toContain('Conservar lo mío');
    expect(saveButton('09:00').disabled).toBe(true);
  });

  it('keeps the row of a cancelled additional that is being edited', () => {
    const extra = { ...MARTA, time: '18:00', additional: true };
    answer([extra]);
    type('Observación', '18:00', 'Trae gafas');
    tick([]);
    expect(conflict()).toContain('se canceló');
    expect(field('Observación', '18:00').value).toBe('Trae gafas');
    click('Descartar lo mío');
    expect(field('Observación', '18:00')).toBeNull();
  });

  it('does not hide what was written when the hour is blocked', () => {
    answer([]);
    type('Nombre', '08:00', 'Pedro');
    tick([], [BLOCK]);
    expect(conflict()).toContain('se bloqueó');
    expect(field('Nombre', '08:00').value).toBe('Pedro');
    click('Descartar lo mío');
    expect(root.querySelectorAll('tr.blocked')).toHaveLength(1);
  });

  it('keeps the last data during an outage, without example data', () => {
    answer([MARTA]);
    tick('down');
    expect(root.querySelector('.stale')).not.toBeNull();
    expect(root.textContent).not.toContain('grilla de prueba');
    expect(field('Nombre', '08:20').value).toBe('Marta Ruiz');
    tick([MARTA]);
    expect(root.querySelector('.stale')).toBeNull();
  });

  it('leaves the example mode when the server comes back', () => {
    answer('down');
    expect(root.textContent).toContain('grilla de prueba');
    tick([MARTA]);
    expect(root.textContent).not.toContain('grilla de prueba');
    expect(field('Nombre', '08:20').value).toBe('Marta Ruiz');
  });

  it('keeps the other rows after saving one', () => {
    answer([MARTA, LUIS]);
    type('Observación', '08:20', 'Trae gafas');
    type('Observación', '09:00', 'Control');
    save('09:00');
    const saved = { ...LUIS, notes: 'Control' };
    http.expectOne((r) => r.method === 'PATCH').flush(saved);
    answer([MARTA, saved]);
    expect(field('Observación', '08:20').value).toBe('Trae gafas');
    expect(saveButton('09:00').disabled).toBe(true);
    expect(conflict()).toBeNull();
  });

  it('does not report its own save as a conflict', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Control');
    save('08:20');
    const request = http.expectOne((r) => r.method === 'PATCH');
    const saved = { ...MARTA, notes: 'Control' };
    tick([saved]);
    expect(conflict()).toBeNull();
    request.flush(saved);
    answer([saved]);
    expect(conflict()).toBeNull();
    expect(saveButton('08:20').disabled).toBe(true);
  });

  it('keeps the row unsaved, with its text, when the connection fails while saving', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Control');
    save('08:20');
    http.expectOne((r) => r.method === 'PATCH').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(root.querySelector('.row-error')?.textContent).toContain('No hay conexión');
    expect(field('Observación', '08:20').value).toBe('Control');
    expect(saveButton('08:20').disabled).toBe(false);
  });

  it('refreshes at once when the server says the hour was taken', () => {
    answer([]);
    type('Nombre', '09:00', 'Pedro');
    type('Teléfono', '09:00', '3001112233');
    type('Cédula', '09:00', '1000000001');
    save('09:00');
    http.expectOne((r) => r.method === 'POST').flush({ code: 'SLOT_TAKEN' }, { status: 409, statusText: 'x' });
    answer([LUIS]);
    expect(conflict()).toContain('Luis Gómez');
    expect(field('Nombre', '09:00').value).toBe('Pedro');
  });

  function fillPedro(hora: string): void {
    type('Nombre', hora, 'Pedro Paz');
    type('Teléfono', hora, '3001112233');
    type('Cédula', hora, '1000000001');
  }

  it('never retries a failed save over the patient who took the hour meanwhile', () => {
    answer([]);
    fillPedro('09:00');
    save('09:00');
    const request = http.expectOne((r) => r.method === 'POST');
    tick([LUIS]);
    request.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(conflict()).toContain('Luis Gómez');
    expect(saveButton('09:00').disabled).toBe(true);
    save('09:00');
    http.expectNone((r) => r.method === 'PATCH');
    expect(field('Nombre', '09:00').value).toBe('Pedro Paz');
  });

  it('lets the patient of a taken hour be booked at another one', () => {
    answer([]);
    fillPedro('09:00');
    tick([LUIS]);
    http.expectOne(LOOKUP).flush(NOBODY);
    fillPedro('09:20');
    save('09:20');
    http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'POST').flush({}, { status: 500, statusText: 'x' });
  });

  it('keeps the confirmation of the bot when reception only changed the note', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Trae gafas');
    tick([{ ...MARTA, attendance: 'CONFIRMO' }]);
    click('Conservar lo mío');
    save('08:20');
    const request = http.expectOne((r) => r.method === 'PATCH');
    expect(request.request.body).toMatchObject({ notes: 'Trae gafas', attendance: 'CONFIRMO' });
    request.flush({}, { status: 500, statusText: 'x' });
  });

  it('does not offer to keep mine when the same row now belongs to another patient', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Trae gafas');
    tick([{ ...LUIS, id: MARTA.id, time: MARTA.time }]);
    expect(conflict()).toContain('Luis Gómez');
    expect(conflict()).not.toContain('Conservar lo mío');
  });

  it('lets a patient move to another hour right after deleting the first one', () => {
    answer([MARTA]);
    for (const name of ['Nombre', 'Teléfono', 'Observación', 'Cédula']) {
      type(name, '08:20', '');
    }
    for (const name of ['Nombre', 'Teléfono']) {
      type(name, '08:20', '');
    }
    save('08:20');
    http.expectOne((r) => r.method === 'DELETE').flush(null);
    answer('down');
    type('Nombre', '09:00', 'Marta Ruiz');
    type('Teléfono', '09:00', '3205554433');
    type('Cédula', '09:00', '52000111');
    save('09:00');
    http.expectOne((r) => r.method === 'POST').flush({}, { status: 500, statusText: 'x' });
  });

  it('keeps what is typed in a row while it is being saved', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Control');
    save('08:20');
    type('Nombre', '08:20', 'Marta Ruiz Paz');
    const saved = { ...MARTA, notes: 'Control' };
    http.expectOne((r) => r.method === 'PATCH').flush(saved);
    answer([saved]);
    expect(field('Nombre', '08:20').value).toBe('Marta Ruiz Paz');
    expect(saveButton('08:20').disabled).toBe(false);
    expect(conflict()).toBeNull();
  });

  it('shows the saved appointment after leaving the date and coming back during the save', () => {
    answer([]);
    fillPedro('09:00');
    save('09:00');
    const request = http.expectOne((r) => r.method === 'POST');
    const date = root.querySelector('input[type="date"]') as HTMLInputElement;
    for (const day of ['2026-12-22', '2026-12-21']) {
      date.value = day;
      date.dispatchEvent(new Event('change'));
      answer([]);
    }
    type('Nombre', '09:20', 'Luis');
    const pedro = { ...LUIS, id: 'c3', patientName: 'Pedro Paz', documentNumber: '1000000001' };
    request.flush(pedro);
    fixture.detectChanges();
    expect(saveButton('09:00').disabled).toBe(true);
    answer([pedro]);
    expect(field('Nombre', '09:00').value).toBe('Pedro Paz');
    expect(saveButton('09:00').disabled).toBe(true);
    expect(field('Nombre', '09:20').value).toBe('Luis');
  });

  it('does not give another patient the confirmation of the previous one', () => {
    answer([MARTA]);
    fillPedro('08:20');
    tick([{ ...MARTA, attendance: 'CONFIRMO', notes: 'Control' }]);
    http.expectOne(LOOKUP).flush(NOBODY);
    click('Conservar lo mío');
    save('08:20');
    const request = http.expectOne((r) => r.method === 'PATCH');
    expect(request.request.body).toMatchObject({ patientName: 'Pedro Paz', documentNumber: '1000000001', attendance: null });
    expect(request.request.body.notes ?? '').toBe('');
    request.flush({}, { status: 500, statusText: 'x' });
  });

  it('clears the error when the unanswered save did reach the server', () => {
    answer([MARTA]);
    type('Observación', '08:20', 'Control');
    save('08:20');
    http.expectOne((r) => r.method === 'PATCH').error(new ProgressEvent('error'));
    tick([{ ...MARTA, notes: 'Control' }]);
    expect(root.querySelector('.row-error')).toBeNull();
    expect(conflict()).toBeNull();
  });

  describe('la cita cambia mientras Guardar espera la búsqueda', () => {
    it.each([
      ['otra cita ocupa la hora', '09:00', [LUIS], 'Luis Gómez'],
      ['el bot confirma la cita', '08:20', [{ ...MARTA, attendance: 'CONFIRMO' }], 'Esta cita cambió'],
      ['el bot cancela la cita', '08:20', [], 'se canceló'],
    ])('sends nothing and warns: %s', (_, hora, after, text) => {
      answer(hora === '08:20' ? [MARTA] : []);
      vi.advanceTimersByTime(REFRESH_MS - 500);
      fillPedro(hora);
      saveButton(hora).click();
      const lookup = http.expectOne(LOOKUP);
      vi.advanceTimersByTime(500);
      answer(after);
      lookup.flush(NOBODY);
      fixture.detectChanges();
      http.expectNone((r) => r.url.startsWith(APPOINTMENTS));
      expect(conflict()).toContain(text);
      expect(field('Nombre', hora).value).toBe('Pedro Paz');
      expect(saveButton(hora).disabled).toBe(true);
      expect(root.querySelector('.row-error')).toBeNull();
    });
  });

  describe('nunca mezcla dos pacientes sin avisar', () => {
    const ANA = { found: true, patientName: 'Ana Pérez', phone: '573001234567' };
    const MISMATCH = 'Los datos no coinciden con esa cédula';
    const error = () => root.querySelector('.row-error')?.textContent ?? '';
    const isWrite = (r: { url: string; method: string }) => r.url.startsWith(APPOINTMENTS) && r.method !== 'GET';

    it('shows the mismatch that the change of the appointment was hiding', () => {
      answer([MARTA]);
      vi.advanceTimersByTime(REFRESH_MS - 500);
      type('Cédula', '08:20', '1012345678');
      saveButton('08:20').click();
      const lookup = http.expectOne(LOOKUP);
      vi.advanceTimersByTime(500);
      answer([{ ...MARTA, attendance: 'CONFIRMO' }]);
      lookup.flush(ANA);
      fixture.detectChanges();
      vi.advanceTimersByTime(5000);
      click('Conservar lo mío');
      expect(error()).toContain(MISMATCH);
      saveButton('08:20').click();
      http.expectNone(isWrite);
    });

    it('keeps the mismatch found while the previous save was finishing', () => {
      answer([]);
      fillPedro('09:00');
      save('09:00');
      const write = http.expectOne(isWrite);
      type('Cédula', '09:00', '1012345678');
      vi.advanceTimersByTime(600);
      http.expectOne(LOOKUP).flush(ANA);
      const pedro = { ...LUIS, id: 'c3', patientName: 'Pedro Paz', documentNumber: '1000000001', phone: '573001112233' };
      write.flush(pedro);
      answer([pedro]);
      expect(field('Cédula', '09:00').value).toBe('1012345678');
      expect(row('09:00').textContent).toContain('Registrado como Ana Pérez');
      saveButton('09:00').click();
      fixture.detectChanges();
      http.expectNone(isWrite);
      expect(error()).toContain(MISMATCH);
    });
  });

  it('still asks to confirm the phone when the save of the previous patient ends', () => {
    answer([]);
    fillPedro('09:00');
    save('09:00');
    const write = http.expectOne((r) => r.method === 'POST' && r.url === APPOINTMENTS);
    type('Cédula', '09:00', '1012345678');
    vi.advanceTimersByTime(600);
    http.expectOne(LOOKUP).flush({ found: true, patientName: 'Ana Pérez', phone: null });
    fixture.detectChanges();
    click('Usar datos', row('09:00'));
    expect(row('09:00').textContent).toContain('falta confirmar el celular');
    const pedro = { ...LUIS, id: 'c3', patientName: 'Pedro Paz', documentNumber: '1000000001', phone: '573001112233' };
    write.flush(pedro);
    answer([pedro]);
    expect(row('09:00').textContent).toContain('falta confirmar el celular');
  });

  it('sends once when an old failed save enables the button of a waiting row', () => {
    answer([]);
    fillPedro('09:00');
    save('09:00');
    const old = http.expectOne((r) => r.method === 'POST' && r.url === APPOINTMENTS);
    const date = root.querySelector('input[type="date"]') as HTMLInputElement;
    for (const day of ['2026-12-22', '2026-12-21']) {
      date.value = day;
      date.dispatchEvent(new Event('change'));
      answer([]);
    }
    fillPedro('09:00');
    saveButton('09:00').click();
    old.flush({}, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    saveButton('09:00').click();
    http.expectOne(LOOKUP).flush(NOBODY);
    fixture.detectChanges();
    http.expectOne((r) => r.method === 'POST' && r.url === APPOINTMENTS).flush({}, { status: 500, statusText: 'x' });
  });

  describe('la tabla no se mueve bajo la persona', () => {
    const scroll = vi.fn();
    const rect = (top: number, bottom: number) => ({ left: 0, right: 900, top, bottom }) as DOMRect;

    beforeEach(() => {
      Element.prototype.scrollIntoView = scroll.mockClear();
      document.body.append(root);
      // Tabla de 500 px; la fila en uso baja lo que ocupe cada aviso que aparezca antes.
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.matches('.table-scroll')) {
          return rect(0, 500);
        }
        if (this.matches('th')) {
          return rect(0, 40);
        }
        const before = Array.from(root.querySelectorAll('.row-conflict, .stale')).filter(
          (item) => item.compareDocumentPosition(this) & Node.DOCUMENT_POSITION_FOLLOWING,
        );
        return rect(200 + 55 * before.length, 240 + 55 * before.length);
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
      root.remove();
    });

    const table = () => root.querySelector('.table-scroll')!;

    it('keeps the row in use when a warning appears above it', () => {
      answer([MARTA]);
      type('Observación', '08:20', 'Trae gafas');
      field('Nombre', '10:00').focus();
      tick([{ ...MARTA, attendance: 'LLEGO' }]);
      expect(conflict()).not.toBeNull();
      expect(table().scrollTop).toBe(55);
      expect(scroll).not.toHaveBeenCalled();
    });

    it('keeps the row under the mouse, even with the focus in another one', () => {
      answer([MARTA]);
      type('Observación', '08:20', 'Trae gafas');
      field('Nombre', '08:00').focus();
      const query = root.querySelector.bind(root);
      vi.spyOn(root, 'querySelector').mockImplementation((selector: string) =>
        selector.endsWith(':hover') ? row('10:00') : query(selector),
      );
      tick([{ ...MARTA, attendance: 'LLEGO' }]);
      expect(table().scrollTop).toBe(55);
    });

    it('keeps the row in use when the outage note comes and goes', () => {
      answer([MARTA]);
      field('Nombre', '10:00').focus();
      tick('down');
      expect(table().scrollTop).toBe(55);
      tick([MARTA]);
      expect(table().scrollTop).toBe(0);
    });

    it('shows the warning of the row in use, once', () => {
      answer([MARTA]);
      type('Observación', '08:20', 'Trae gafas');
      field('Observación', '08:20').focus();
      const changed = { ...MARTA, attendance: 'LLEGO' };
      tick([changed]);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(root.querySelector('.row-conflict'));
      tick([changed]);
      expect(scroll).toHaveBeenCalledTimes(1);
    });

    it('shows the warning found when Guardar stops waiting', () => {
      answer([]);
      vi.advanceTimersByTime(REFRESH_MS - 500);
      fillPedro('09:00');
      saveButton('09:00').focus();
      saveButton('09:00').click();
      const lookup = http.expectOne(LOOKUP);
      vi.advanceTimersByTime(500);
      answer([LUIS]);
      expect(scroll).not.toHaveBeenCalled();
      lookup.flush(NOBODY);
      fixture.detectChanges();
      expect(scroll.mock.contexts[0]).toBe(root.querySelector('.row-conflict'));
    });
  });

  it('rests while the tab is hidden and refreshes on return', () => {
    answer([MARTA]);
    hidden = true;
    vi.advanceTimersByTime(REFRESH_MS * 3);
    http.expectNone((r) => r.url === APPOINTMENTS);
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    answer([MARTA, LUIS]);
    expect(field('Nombre', '09:00').value).toBe('Luis Gómez');
  });

  it('does not pile up requests on a slow connection and stops when destroyed', () => {
    answer([MARTA]);
    vi.advanceTimersByTime(REFRESH_MS);
    const slow = http.expectOne((r) => r.url === APPOINTMENTS);
    http.match(() => true);
    vi.advanceTimersByTime(REFRESH_MS - 1);
    http.expectNone(() => true);
    fixture.destroy();
    expect(slow.cancelled).toBe(true);
    vi.advanceTimersByTime(REFRESH_MS * 2);
    http.expectNone(() => true);
  });
});
