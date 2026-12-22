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

  function setup(
    usuario: Partial<PanelUser> = {},
    serverDown = false,
    exceptions: object[] = [],
  ): void {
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
    answerLoad([SAVED], serverDown, exceptions);
  }

  function answerLoad(citas: unknown[] = [], serverDown = false, specials: object[] = []): void {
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
      exceptions.flush(specials);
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
  const useButton = () => button('Usar datos') ?? null;
  const row = (hora = '08:00') => [field('Nombre', hora).value, field('Teléfono', hora).value];

  function button(text: string, hora = '08:00'): HTMLButtonElement {
    const line = field('Cédula', hora).closest('tr')!;
    // «Usar datos» pasa a la fila del mensaje cuando lo hay.
    const message = line.nextElementSibling?.matches('.row-error') ? line.nextElementSibling : null;
    const buttons = [line, message].flatMap((item) =>
      Array.from(item?.querySelectorAll('button') ?? []),
    );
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

  describe('Guardar con la búsqueda pendiente', () => {
    const CONFLICT = 'Los datos no coinciden con esa cédula';
    const isWrite = (r: { url: string; method: string }) =>
      r.url.startsWith(APPOINTMENTS) && r.method !== 'GET';

    function fill(nombre: string, telefono: string, hora = '08:00', cedula = '1012345678'): void {
      type('Nombre', nombre, hora);
      type('Teléfono', telefono, hora);
      type('Cédula', cedula, hora);
    }

    function save(hora = '08:00'): void {
      button('Guardar', hora).click();
      fixture.detectChanges();
    }

    const saving = (hora = '08:00') =>
      button('Guardando…', hora)?.getAttribute('aria-disabled') === 'true';
    const error = () => root.querySelector('.row-error')?.textContent?.trim() ?? '';

    /** Una sola escritura, con estos datos; la responde y atiende la recarga. */
    function expectWrite(body: object, method = 'POST'): void {
      const request = http.expectOne(isWrite);
      expect(request.request.method).toBe(method);
      expect(request.request.body).toMatchObject(body);
      request.flush({});
      answerLoad([SAVED]);
      wait(3000);
      http.expectNone(isWrite);
      http.expectNone(LOOKUP);
    }

    function changeDate(value: string): void {
      const date = root.querySelector('input[type="date"]') as HTMLInputElement;
      date.value = value;
      date.dispatchEvent(new Event('change'));
    }

    it('searches at once, waits for the match and saves a single time', () => {
      setup();
      fill('Ana Pérez', '300 123 4567');
      blur();
      save();
      expect(saving()).toBe(true);
      http.expectNone(isWrite);
      const search = http.expectOne(LOOKUP);
      wait(1000);
      http.expectNone(LOOKUP);
      button('Guardando…').click();
      answer(ANA, search);
      expectWrite({ patientName: 'Ana Pérez', documentNumber: '1012345678', time: '08:00' });
    });

    it('waits for the search already running and saves a new patient', () => {
      setup();
      fill('Rosa Díaz', '3001112233');
      wait();
      const search = http.expectOne(LOOKUP);
      save();
      http.expectNone(LOOKUP);
      http.expectNone(isWrite);
      answer(NOBODY, search);
      expectWrite({ patientName: 'Rosa Díaz' });
    });

    it('validates the row before waiting', () => {
      setup();
      type('Cédula', '1012345678');
      save();
      expect(error()).toContain('Escribe nombre');
      http.expectNone(LOOKUP);
      wait();
      answer(NOBODY);
    });

    it('stops «Pedro Prueba» in a new row until Guardar is pressed again', () => {
      setup();
      fill('Pedro Prueba', '3110000000');
      save();
      answer(ANA);
      http.expectNone(isWrite);
      expect(notice()).toBe('✓ Registrado como Ana Pérez');
      expect(useButton()).not.toBeNull();
      expect(error()).toContain(CONFLICT);
      expect(saving()).toBe(false);
      expect(row()).toEqual(['Pedro Prueba', '3110000000']);
      wait(800);
      save();
      expectWrite({ patientName: 'Pedro Prueba', phone: '3110000000' });
    });

    it('stops the document of Ana over the saved appointment of Marta Ruiz', () => {
      setup();
      type('Cédula', '1012345678', '08:20');
      save('08:20');
      answer(ANA);
      http.expectNone(isWrite);
      expect(error()).toContain(CONFLICT);
      button('Usar datos', '08:20').click();
      fixture.detectChanges();
      expect(error()).toBe('');
      save('08:20');
      expectWrite({ patientName: 'Ana Pérez', phone: '3001234567' }, 'PATCH');
    });

    it('stops when only the phone is different', () => {
      setup();
      fill('Ana Pérez', '3110000000');
      save();
      answer(ANA);
      http.expectNone(isWrite);
      expect(error()).toContain(CONFLICT);
    });

    it('saves at once when the conflict was already on screen', () => {
      setup();
      fill('Pedro Prueba', '3110000000');
      wait();
      answer(ANA);
      wait(800);
      save();
      expectWrite({ patientName: 'Pedro Prueba' });
    });

    it.each(['Guardar', 'la búsqueda normal'])(
      'sends nothing in the 800 ms after a conflict found by %s, however many clicks',
      (origen) => {
        setup();
        fill('Pedro Prueba', '3110000000');
        if (origen === 'Guardar') {
          save();
        } else {
          wait();
        }
        answer(ANA);
        save();
        wait(400);
        save();
        wait(399);
        save();
        http.expectNone(isWrite);
        expect(error()).toContain(CONFLICT);
        expect(notice()).toBe('✓ Registrado como Ana Pérez');
        wait(1);
        save();
        expectWrite({ patientName: 'Pedro Prueba' });
      },
    );

    it('does not hold the save when the edit solves the conflict', () => {
      setup();
      fill('Pedro Prueba', '3001234567');
      save();
      answer(ANA);
      type('Nombre', 'Ana Pérez');
      save();
      expectWrite({ patientName: 'Ana Pérez' });
    });

    it('ignores Enter held down on Guardar', () => {
      setup();
      const press = (repeat: boolean) => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true });
        button('Guardar').dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(press(false)).toBe(false);
      expect(press(true)).toBe(true);
    });

    it('keeps the focus on Guardar while it waits and when it stops', () => {
      setup();
      document.body.append(root);
      fill('Pedro Prueba', '3110000000');
      button('Guardar').focus();
      save();
      expect(document.activeElement).toBe(button('Guardando…'));
      expect(button('Guardando…').disabled).toBe(false);
      answer(ANA);
      expect(document.activeElement).toBe(button('Guardar'));
    });

    it('shows the registered name and one «Usar datos» next to the message', () => {
      setup();
      fill('Pedro Prueba', '3110000000');
      save();
      answer(ANA);
      const message = root.querySelector('.row-error')!;
      expect(message.textContent).toContain('Registrado como Ana Pérez');
      // El nombre ya lo anuncia el aviso de la cédula: aquí es solo visual.
      expect(message.querySelector('[role="alert"]')?.textContent).not.toContain('Ana Pérez');
      expect(message.querySelector('[aria-hidden="true"]')?.textContent).toContain('Ana Pérez');
      expect(root.querySelectorAll('.usar-datos').length).toBe(1);
      expect(message.contains(useButton())).toBe(true);
    });

    it.each([422, 429, 403, 500])(
      'saves what is written when the search fails with %i',
      (status) => {
        setup();
        fill('Pedro Prueba', '3110000000');
        save();
        answer(status);
        expectWrite({ patientName: 'Pedro Prueba' });
      },
    );

    it('does not save when the search answers 401', () => {
      setup();
      fill('Pedro Prueba', '3110000000');
      save();
      answer(401);
      wait(3000);
      http.expectNone(isWrite);
      expect(saving()).toBe(false);
    });

    it('waits 2 s at most and drops the late answer', () => {
      setup();
      fill('Pedro Prueba', '3110000000');
      save();
      const search = http.expectOne(LOOKUP);
      wait(1999);
      http.expectNone(isWrite);
      wait(1);
      expect(search.cancelled).toBe(true);
      expectWrite({ patientName: 'Pedro Prueba' });
    });

    it.each(['Nombre', 'Teléfono', 'Observación', 'Cédula', 'Asistencia'])(
      'drops the waiting save when «%s» is edited',
      (name) => {
        setup();
        fill('Ana Pérez', '3001234567');
        save();
        if (name === 'Asistencia') {
          const select = root.querySelector('[aria-label="Asistencia 08:00"]') as HTMLSelectElement;
          select.value = 'LLEGO';
          select.dispatchEvent(new Event('change'));
          fixture.detectChanges();
        } else {
          type(name, name === 'Cédula' ? '1012345679' : '3009998877');
        }
        expect(saving()).toBe(false);
        expect(button('Guardar').disabled).toBe(false);
        wait(3000);
        http.match(LOOKUP).forEach((r) => !r.cancelled && answer(ANA, r));
        wait(3000);
        http.expectNone(isWrite);
      },
    );

    it('drops the waiting save when the date or the office changes', () => {
      setup();
      fill('Ana Pérez', '3001234567');
      save();
      changeDate('2026-12-22');
      expect(http.expectOne(LOOKUP).cancelled).toBe(true);
      answerLoad();
      expect(row()).toEqual(['', '']);

      fill('Ana Pérez', '3001234567', '09:00');
      save('09:00');
      const office = root.querySelector('select') as HTMLSelectElement;
      office.value = 'B';
      office.dispatchEvent(new Event('change'));
      expect(http.expectOne(LOOKUP).cancelled).toBe(true);
      answerLoad();
      expect(row('09:00')).toEqual(['', '']);
      wait(3000);
      http.expectNone(isWrite);
    });

    it('drops the waiting save when the session is lost or the view is destroyed', () => {
      setup();
      fill('Ana Pérez', '3001234567');
      save();
      TestBed.inject(SessionStore).clear();
      http.expectOne(LOOKUP).flush(ANA);
      http.expectNone(isWrite);
      fixture.destroy();
      TestBed.resetTestingModule();

      setup();
      fill('Ana Pérez', '3001234567');
      save();
      fixture.destroy();
      expect(http.expectOne(LOOKUP).cancelled).toBe(true);
      vi.advanceTimersByTime(3000);
      http.expectNone(isWrite);
    });

    /** 09:00 se guarda de inmediato (su búsqueda ya falló) y otra fila queda esperando la suya. */
    function saveTwoRows(hora = '08:00'): { other: TestRequest; search: TestRequest } {
      setup();
      fill('Rosa Díaz', '3001112233', '09:00', '1099999999');
      wait();
      answer(500);
      save('09:00');
      const other = http.expectOne(isWrite);
      if (hora === '08:00') {
        fill('Pedro Prueba', '3110000000');
      } else {
        type('Cédula', '1012345678', hora);
      }
      save(hora);
      return { other, search: http.expectOne(LOOKUP) };
    }

    it('keeps the waiting save when another row reloads the day', () => {
      const { other, search } = saveTwoRows();
      other.flush({});
      expect(search.cancelled).toBe(false);
      answerLoad([SAVED]);
      expect(saving()).toBe(true);
      expect(row()).toEqual(['Pedro Prueba', '3110000000']);
      answer(NOBODY, search);
      expectWrite({ patientName: 'Pedro Prueba', date: '2026-12-21', time: '08:00', office: 'A' });
    });

    it('keeps the conflict found while the day was reloading', () => {
      const { other, search } = saveTwoRows();
      other.flush({});
      search.flush(ANA);
      answerLoad([SAVED]);
      expect(row()).toEqual(['Pedro Prueba', '3110000000']);
      expect(notice()).toBe('✓ Registrado como Ana Pérez');
      expect(error()).toContain(CONFLICT);
      http.expectNone(isWrite);
      // El plazo cuenta desde que la recarga vuelve a mostrar la fila.
      save();
      http.expectNone(isWrite);
      wait(800);
      save();
      expectWrite({ patientName: 'Pedro Prueba' });
    });

    it('starts the 800 ms again when a reload shows the conflict anew', () => {
      const { other, search } = saveTwoRows();
      answer(ANA, search);
      wait(700);
      other.flush({});
      answerLoad([SAVED]);
      wait(799);
      save();
      http.expectNone(isWrite);
      wait(1);
      save();
      expectWrite({ patientName: 'Pedro Prueba' });
    });

    it('protects from a reload the row whose save was held by the 800 ms', () => {
      setup();
      fill('Rosa Díaz', '3001112233', '09:00', '1099999999');
      wait();
      answer(500);
      save('09:00');
      const other = http.expectOne(isWrite);
      fill('Pedro Prueba', '3110000000');
      wait();
      // Conflicto de la búsqueda normal: hasta aquí nadie había pulsado Guardar en la fila.
      answer(ANA);
      save();
      http.expectNone(isWrite);
      other.flush({});
      answerLoad([SAVED]);
      expect(row()).toEqual(['Pedro Prueba', '3110000000']);
      expect(error()).toContain(CONFLICT);
    });

    describe('desplazamiento hasta el mensaje', () => {
      const scroll = vi.fn();
      const box = (left: number, top: number, right: number, bottom: number) =>
        ({ left, top, right, bottom }) as DOMRect;

      beforeEach(() => {
        scroll.mockClear();
        Element.prototype.scrollIntoView = scroll;
      });

      afterEach(() => {
        vi.restoreAllMocks();
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
        root.remove();
      });

      /** Conflicto en 08:00 con el foco en `focused` y su Guardar en `place`; tabla de 300 × 500. */
      function conflict(focused: () => HTMLElement, place: DOMRect, line = () => place): void {
        setup();
        document.body.append(root);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
          this: Element,
        ) {
          if (this.matches('.table-scroll')) {
            return box(0, 0, 300, 500);
          }
          if (this.matches('tr')) {
            return line();
          }
          return this.matches('th') ? box(0, 0, 300, 40) : place;
        });
        fill('Pedro Prueba', '3110000000');
        save();
        focused().focus();
        answer(ANA);
        expect(error()).toContain(CONFLICT);
      }

      const VISIBLE = box(200, 450, 290, 490);

      it('moves just enough while the person is still in the row', () => {
        conflict(() => button('Guardando…'), VISIBLE);
        expect(scroll).toHaveBeenCalledTimes(1);
        expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
        expect(scroll.mock.contexts[0]).toBe(root.querySelector('.row-error'));
      });

      it('does not move when the person is already in another row', () => {
        conflict(() => field('Nombre', '16:20'), VISIBLE);
        expect(scroll).not.toHaveBeenCalled();
      });

      it('keeps the row in use where it was when the message grows above it', () => {
        conflict(
          () => field('Nombre', '16:20'),
          VISIBLE,
          // La fila en uso baja 220 px al aparecer el mensaje.
          () => box(0, root.querySelector('.row-error') ? 420 : 200, 900, 460),
        );
        expect(scroll).not.toHaveBeenCalled();
        expect(root.querySelector('.table-scroll')!.scrollTop).toBe(220);
      });

      it.each([
        ['debajo', box(200, 510, 290, 550)],
        ['tapado por el encabezado', box(200, 0, 290, 38)],
        ['a la derecha', box(310, 450, 400, 490)],
        ['a la izquierda', box(-100, 450, -10, 490)],
      ])('does not move when Guardar is out of sight: %s', (_, place) => {
        conflict(() => button('Guardando…'), place);
        expect(scroll).not.toHaveBeenCalled();
      });
    });

    it('does nothing when the server rejects a save after leaving the view', () => {
      setup();
      fill('Ana Pérez', '3001234567');
      wait();
      answer(500);
      save();
      const write = http.expectOne(isWrite);
      fixture.destroy();
      expect(() => {
        write.flush({ code: 'X' }, { status: 422, statusText: 'Error' });
        // rxjs relanza en un temporizador lo que falle al atender el error.
        vi.advanceTimersByTime(10);
      }).not.toThrow();
    });

    describe.each(['después de las citas', 'antes de las citas', 'con error'])(
      'hora de un horario especial que llega %s',
      (llegada) => {
        const SPECIAL = {
          id: 'e1',
          date: '2026-12-21',
          office: 'A',
          startTime: '07:00',
          endTime: '15:00',
          lunchStart: '12:00',
          lunchEnd: '13:00',
          reason: null,
        };

        /** 09:00 se está guardando y 07:00, que solo existe en el horario especial, espera. */
        function saveSpecialRow(): { other: TestRequest; search: TestRequest } {
          setup({}, false, [SPECIAL]);
          fill('Rosa Díaz', '3001112233', '09:00', '1099999999');
          wait();
          answer(500);
          save('09:00');
          const other = http.expectOne(isWrite);
          fill('Pedro Prueba', '3110000000', '07:00');
          save('07:00');
          return { other, search: http.expectOne(LOOKUP) };
        }

        function reload(other: TestRequest, citas: object[] = [SAVED]): void {
          other.flush({});
          http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks').flush([]);
          const list = http.expectOne((r) => r.url === APPOINTMENTS && r.method === 'GET');
          const specials = http.expectOne((r) => r.url === '/api/v1/panel/schedule-exceptions');
          if (llegada === 'antes de las citas') {
            specials.flush([SPECIAL]);
          }
          list.flush(citas);
          fixture.detectChanges();
          if (llegada === 'después de las citas') {
            specials.flush([SPECIAL]);
          } else if (llegada === 'con error') {
            specials.flush(null, { status: 500, statusText: 'Error' });
          }
          fixture.detectChanges();
        }

        it('keeps the waiting save and its search', () => {
          const { other, search } = saveSpecialRow();
          reload(other);
          expect(search.cancelled).toBe(false);
          expect(row('07:00')).toEqual(['Pedro Prueba', '3110000000']);
          expect(saving('07:00')).toBe(true);
          answer(ANA, search);
          wait(3000);
          http.expectNone(isWrite);
          expect(error()).toContain(CONFLICT);
        });

        it('keeps the conflict, also after solving it', () => {
          const { other, search } = saveSpecialRow();
          answer(ANA, search);
          reload(other);
          expect(row('07:00')).toEqual(['Pedro Prueba', '3110000000']);
          expect(error()).toContain(CONFLICT);
          button('Usar datos', '07:00').click();
          fixture.detectChanges();
          expect(row('07:00')).toEqual(['Ana Pérez', '3001234567']);
          save('07:00');
          expectWrite({ patientName: 'Ana Pérez', time: '07:00' });
        });

        it('shows the appointment that someone else put there', () => {
          const { other, search } = saveSpecialRow();
          reload(other, [{ ...SAVED, id: 'c9', time: '07:00' }]);
          expect(search.cancelled).toBe(true);
          expect(row('07:00')).toEqual(['Marta Ruiz', '3205554433']);
          expect(error()).toContain('no se guardó');
          wait(3000);
          http.expectNone(isWrite);
        });

        it('never leaves the row of an appointment empty', () => {
          const { other, search } = saveSpecialRow();
          answer(ANA, search);
          reload(other, [
            { ...SAVED, time: '07:20' },
            { ...SAVED, id: 'c2', time: '12:20' },
          ]);
          for (const hora of ['07:20', '12:20']) {
            expect(field('Cédula', hora).value).toBe('52000111');
            expect(row(hora)).toEqual(['Marta Ruiz', '3205554433']);
            expect(button('Guardar', hora).disabled).toBe(true);
          }
        });
      },
    );

    it('says so, and does not save, when the reload brings another appointment there', () => {
      const { other, search } = saveTwoRows();
      other.flush({});
      answerLoad([{ ...SAVED, id: 'c9', time: '08:00' }]);
      expect(search.cancelled).toBe(true);
      expect(row()).toEqual(['Marta Ruiz', '3205554433']);
      expect(error()).toContain('no se guardó');
      wait(3000);
      http.expectNone(isWrite);
    });

    const CARLOS = {
      ...SAVED,
      patientName: 'Carlos Mora',
      documentNumber: '79000222',
      phone: '573150001122',
      notes: 'Trae fórmula',
      attendance: 'CONFIRMO',
    };

    describe.each(['en espera', 'en conflicto'])('cita guardada %s', (estado) => {
      function reload(cita: object): TestRequest {
        const { other, search } = saveTwoRows('08:20');
        if (estado === 'en conflicto') {
          answer(ANA, search);
          expect(error()).toContain(CONFLICT);
        }
        other.flush({});
        answerLoad([cita]);
        if (estado === 'en espera') {
          expect(search.cancelled).toBe(cita !== SAVED);
        }
        return search;
      }

      it.each([
        ['otro paciente', CARLOS],
        ['otra nota', { ...SAVED, notes: 'Trae fórmula' }],
        ['otra asistencia', { ...SAVED, attendance: 'LLEGO' }],
      ])('shows the appointment changed by someone else: %s', (_, cita) => {
        reload(cita);
        expect(field('Cédula', '08:20').value).toBe(cita.documentNumber);
        expect(row('08:20')).toEqual([cita.patientName, cita.phone.slice(2)]);
        expect(field('Observación', '08:20').value).toBe(cita.notes ?? '');
        expect(error()).toContain('no se guardó');
        expect(notice('08:20')).toBe('');
        expect(button('Guardar', '08:20').disabled).toBe(true);
        wait(3000);
        http.expectNone(isWrite);
      });

      it('keeps the row when the appointment is the same', () => {
        const search = reload(SAVED);
        expect(field('Cédula', '08:20').value).toBe('1012345678');
        if (estado === 'en espera') {
          answer(ANA, search);
        }
        expect(error()).toContain(CONFLICT);
        http.expectNone(isWrite);
      });
    });

    it.each(['cédula original', 'Usar datos'])(
      'treats the row as any other once the conflict is solved: %s',
      (salida) => {
        const { other, search } = saveTwoRows('08:20');
        answer(ANA, search);
        if (salida === 'Usar datos') {
          button('Usar datos', '08:20').click();
          fixture.detectChanges();
        } else {
          type('Cédula', '52000111', '08:20');
        }
        type('Observación', 'Llamar antes', '08:20');
        other.flush({});
        answerLoad([CARLOS]);
        expect(row('08:20')).toEqual(['Carlos Mora', '3150001122']);
        expect(field('Observación', '08:20').value).toBe('Trae fórmula');
        expect(error()).toBe('');
      },
    );

    it('keeps the patient found when the server rejects the save', () => {
      setup();
      fill('Ana Pérez', '3001234567');
      save();
      answer(ANA);
      http.expectOne(isWrite).flush({ code: 'X' }, { status: 422, statusText: 'Error' });
      fixture.detectChanges();
      expect(error()).toContain('No pudimos guardar');
      expect(notice()).toBe('✓ Paciente registrado');
      type('Nombre', 'Pedro Prueba');
      expect(notice()).toBe('✓ Registrado como Ana Pérez');
      expect(useButton()).not.toBeNull();
    });

    it('does not bring the patient back when the document changed during the save', () => {
      setup();
      fill('Ana Pérez', '3001234567');
      save();
      answer(ANA);
      const write = http.expectOne(isWrite);
      type('Cédula', '1012345679');
      write.flush({ code: 'X' }, { status: 422, statusText: 'Error' });
      fixture.detectChanges();
      expect(notice()).toBe('');
      wait();
      answer(NOBODY);
      expect(notice()).toBe('Paciente nuevo');
    });

    it('deletes an emptied appointment without waiting', () => {
      setup();
      type('Cédula', '1012345678', '08:20');
      type('Nombre', '', '08:20');
      type('Teléfono', '', '08:20');
      type('Cédula', '', '08:20');
      save('08:20');
      http.expectNone(LOOKUP);
      expectWrite({}, 'DELETE');
    });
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
