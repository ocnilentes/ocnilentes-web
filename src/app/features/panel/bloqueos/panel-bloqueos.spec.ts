import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { addIsoDays, bogotaToday } from '../../../panel/panel-access';
import { PanelUser } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';
import { PanelBloqueos } from './panel-bloqueos';

// Forma en inglés que devuelve Agendify (docs/PANEL-API-CONTRACT.md, sección Schedule blocks).
const TODAY = bogotaToday();
const DAY = addIsoDays(TODAY, 3);
const BLOCK = {
  id: 'b1', date: DAY, startTime: '10:00', endTime: '12:00', office: 'B', fullDay: false, reason: 'Reunión', createdBy: 'Ana',
};

describe('PanelBloqueos', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  function setup(usuario: PanelUser, list: unknown[] | 'offline' = [BLOCK]) {
    TestBed.configureTestingModule({
      imports: [PanelBloqueos],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({ token: 't', usuario });
    const fixture = TestBed.createComponent(PanelBloqueos);
    document.body.appendChild(fixture.nativeElement);
    const request = http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks' && r.method === 'GET');
    expect(request.request.params.get('from')).toBe(TODAY);
    expect(request.request.params.get('to')).toBe(addIsoDays(TODAY, 60));
    if (list === 'offline') {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(list);
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const render = () => fixture.detectChanges();
    const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
    const press = (label: string) => {
      Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!.click();
      render();
    };
    const set = (name: string, value: string) => {
      const field = dialog()!.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement;
      field.value = value;
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
      render();
    };
    const openCreate = () => {
      (root.querySelector('.new-block') as HTMLButtonElement).click();
      render();
    };
    return { fixture, root, render, dialog, press, set, openCreate };
  }

  const recepcion: PanelUser = { id: 'r1', nombre: 'Recepción', rol: 'RECEPCION' };
  const doctora: PanelUser = { id: 'd1', nombre: 'Doctora A', rol: 'DOCTOR', consultorio: 'A' };

  it('lists the blocks with schedule, office, reason and creator', () => {
    const { root } = setup(recepcion);
    const row = root.querySelector('tr[data-block="b1"]')!;
    expect(row.textContent).toContain('10:00 a 12:00');
    expect(row.textContent).toContain('Consultorio B');
    expect(row.textContent).toContain('Reunión');
    expect(row.textContent).toContain('Ana');
  });

  it('is read-only for the doctor', () => {
    const { root } = setup(doctora);
    expect(root.querySelector('.new-block')).toBeNull();
    expect(root.querySelector('tr[data-block="b1"] button')).toBeNull();
    expect(root.textContent).toContain('Solo consulta');
  });

  it('creates a time range block and shows it', () => {
    const { root, dialog, press, set, openCreate } = setup(recepcion, []);
    openCreate();
    expect(dialog()!.textContent).toContain('Nuevo bloqueo');
    expect(dialog()!.querySelector('[name="horaInicio"]')).toBeNull();
    set('fecha', DAY);
    (dialog()!.querySelectorAll('input[name="alcance"]')[1] as HTMLInputElement).click();
    (dialog()!.querySelectorAll('input[name="alcance"]')[1] as HTMLInputElement).dispatchEvent(new Event('change'));
    TestBed.tick();
    set('horaInicio', '10:00');
    set('horaFin', '12:00');
    set('consultorio', 'B');
    set('motivo', 'Reunión');
    press('Bloquear');
    const request = http.expectOne((r) => r.url === '/api/v1/panel/schedule-blocks' && r.method === 'POST');
    expect(request.request.body).toEqual({
      date: DAY, endDate: null, startTime: '10:00', endTime: '12:00', office: 'B', reason: 'Reunión',
    });
    request.flush([BLOCK], { status: 201, statusText: 'Created' });
    TestBed.tick();
    expect(dialog()).toBeNull();
    expect(root.querySelector('tr[data-block="b1"]')).not.toBeNull();
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Quedó bloqueado 1 día.');
  });

  it('lists the appointments that prevent the block', () => {
    const { dialog, press, set, openCreate } = setup(recepcion, []);
    openCreate();
    set('fecha', DAY);
    press('Bloquear');
    http
      .expectOne((r) => r.method === 'POST')
      .flush(
        {
          code: 'SCHEDULE_BLOCK_CONFLICT',
          message: 'There are appointments',
          details: { conflicts: [{ id: 'c1', date: DAY, time: '10:20', office: 'A', patientName: 'Luis Gómez' }] },
        },
        { status: 409, statusText: 'Conflict' },
      );
    TestBed.tick();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain('Hay citas agendadas en ese horario');
    expect(dialog()!.querySelector('.conflicts')?.textContent).toContain('10:20 · Consultorio A · Luis Gómez');
    expect(dialog()!.textContent).not.toContain('There are appointments');
  });

  it('asks before removing a block and sends the DELETE', () => {
    const { root, render, dialog, press } = setup(recepcion);
    (root.querySelector('tr[data-block="b1"] button') as HTMLButtonElement).click();
    render();
    expect(dialog()!.textContent).toContain('¿Quitar este bloqueo?');
    press('Quitar');
    const request = http.expectOne('/api/v1/panel/schedule-blocks/b1');
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    TestBed.tick();
    expect(root.querySelector('tr[data-block="b1"]')).toBeNull();
  });

  it('keeps working without server, only on this device', () => {
    const { root, dialog, press, set, openCreate } = setup(recepcion, 'offline');
    expect(root.textContent).toContain('Sin conexión no se ven los bloqueos reales');
    openCreate();
    set('fecha', DAY);
    press('Bloquear');
    http.expectNone('/api/v1/panel/schedule-blocks');
    expect(dialog()).toBeNull();
    expect(root.querySelectorAll('tbody tr').length).toBe(1);
  });
});
