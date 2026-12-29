import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { addIsoDays, bogotaToday } from '../../../panel/panel-access';
import { PanelUser } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';
import { PanelHorarios } from './panel-horarios';

const URL = '/api/v1/panel/schedule-exceptions';
const DAY = addIsoDays(bogotaToday(), 3);
const ITEM = {
  id: 'e1', date: DAY, office: 'A', startTime: '07:00', endTime: '15:00', lunchStart: '12:00', lunchEnd: '13:00',
  reason: 'Cirugía', updatedBy: 'Ana',
};
const CONFLICT = {
  code: 'SCHEDULE_EXCEPTION_CONFLICT',
  message: 'There are appointments',
  details: { conflicts: [{ id: 'c1', date: DAY, time: '16:00', office: 'A', patientName: 'Luis Gómez' }] },
};

describe('PanelHorarios', () => {
  let http: HttpTestingController;
  const recepcion: PanelUser = { id: 'r1', nombre: 'Recepción', rol: 'RECEPCION' };

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  function setup(list: unknown[], usuario = recepcion) {
    TestBed.configureTestingModule({
      imports: [PanelHorarios],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({ token: 't', usuario });
    const fixture = TestBed.createComponent(PanelHorarios);
    document.body.appendChild(fixture.nativeElement);
    const flushList = (items: unknown[]) => {
      http.expectOne((r) => r.url === URL && r.method === 'GET').flush(items);
      fixture.detectChanges();
    };
    flushList(list);
    const root = fixture.nativeElement as HTMLElement;
    const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
    const press = (scope: Element, label: string) => {
      Array.from(scope.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!.click();
      fixture.detectChanges();
    };
    const set = (name: string, value: string) => {
      const field = dialog()!.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement;
      field.value = value;
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
      fixture.detectChanges();
    };
    return { fixture, root, dialog, press, set, flushList };
  }

  it('creates special hours and reloads the list', () => {
    const { fixture, root, dialog, press, set, flushList } = setup([]);
    expect(root.textContent).toContain('se atiende en el horario normal');
    press(root, 'Cambiar horario');
    set('fecha', DAY);
    set('entrada', '07:00');
    set('salida', '15:00');
    set('motivo', 'Cirugía');
    press(dialog()!, 'Guardar');
    const request = http.expectOne((r) => r.url === URL && r.method === 'POST');
    expect(request.request.body).toEqual({
      date: DAY, endDate: null, office: 'A', startTime: '07:00', endTime: '15:00', lunchStart: '12:00',
      lunchEnd: '13:00', reason: 'Cirugía',
    });
    request.flush([ITEM]);
    fixture.detectChanges();
    flushList([ITEM]);
    expect(dialog()).toBeNull();
    const row = root.querySelector('tr[data-exception="e1"]')!;
    expect(row.textContent).toContain('07:00 a 15:00');
    expect(row.textContent).toContain('12:00 a 13:00');
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Se guardó el horario del');
  });

  it('edits the same day with its values and lists the appointments left outside', () => {
    const { fixture, root, dialog, press, set } = setup([ITEM]);
    press(root.querySelector('tr[data-exception="e1"]')!, 'Editar');
    expect(dialog()!.querySelector('[name="fecha"]')).toBeNull();
    expect((dialog()!.querySelector('[name="entrada"]') as HTMLSelectElement).value).toBe('07:00');
    set('salida', '14:00');
    press(dialog()!, 'Guardar');
    const request = http.expectOne((r) => r.method === 'POST');
    expect(request.request.body).toMatchObject({ date: DAY, office: 'A', endTime: '14:00', reason: 'Cirugía' });
    request.flush(CONFLICT, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain('quedarían por fuera');
    expect(dialog()!.querySelector('.conflicts')?.textContent).toContain('16:00 · Consultorio A · Luis Gómez');
    expect(dialog()!.textContent).not.toContain('There are appointments');
  });

  it('creates the same hours for both offices at once', () => {
    const { fixture, root, dialog, press, set, flushList } = setup([]);
    press(root, 'Cambiar horario');
    set('fecha', DAY);
    set('entrada', '07:00');
    set('consultorio', 'AMBOS');
    expect((dialog()!.querySelector('[name="entrada"]') as HTMLSelectElement).value).toBe('07:00');
    expect(dialog()!.textContent).toContain('Los dos quedan con estas mismas horas');
    press(dialog()!, 'Guardar');
    const request = http.expectOne((r) => r.method === 'POST');
    expect(request.request.body).toMatchObject({ date: DAY, office: null, startTime: '07:00' });
    const both = [ITEM, { ...ITEM, id: 'e2', office: 'B' }];
    request.flush(both);
    fixture.detectChanges();
    flushList(both);
    expect(root.querySelector('[role="status"]')?.textContent).toMatch(/Se guardó el horario del .* en ambos consultorios/);
  });

  it('extends an edited day to both offices and lists the conflicts of each one', () => {
    const { fixture, root, dialog, press, set } = setup([ITEM]);
    press(root.querySelector('tr[data-exception="e1"]')!, 'Editar');
    set('consultorio', 'AMBOS');
    press(dialog()!, 'Guardar');
    const request = http.expectOne((r) => r.method === 'POST');
    expect(request.request.body).toMatchObject({ date: DAY, office: null, startTime: '07:00', reason: 'Cirugía' });
    const [conflict] = CONFLICT.details.conflicts;
    const conflicts = [conflict, { ...conflict, id: 'c2', office: 'B', patientName: 'Sofía Ruiz' }];
    request.flush({ ...CONFLICT, details: { conflicts } }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(dialog()!.querySelectorAll('.conflicts li')).toHaveLength(2);
    expect(dialog()!.querySelector('.conflicts')?.textContent).toContain('Consultorio B · Sofía Ruiz');
  });

  it('goes back to the regular hours, unless an appointment prevents it', () => {
    const { fixture, root, dialog, press } = setup([ITEM]);
    press(root.querySelector('tr[data-exception="e1"]')!, 'Quitar');
    press(dialog()!, 'Quitar');
    http.expectOne(`${URL}/e1`).flush(CONFLICT, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(dialog()!.querySelector('.conflicts')?.textContent).toContain('Luis Gómez');
    press(dialog()!, 'Quitar');
    const request = http.expectOne(`${URL}/e1`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(dialog()).toBeNull();
    expect(root.querySelector('tr[data-exception="e1"]')).toBeNull();
  });

  it('shows the closed-day error next to the date', () => {
    const { fixture, root, dialog, press } = setup([]);
    press(root, 'Cambiar horario');
    press(dialog()!, 'Guardar');
    http.expectOne((r) => r.method === 'POST').flush({ code: 'CLINIC_CLOSED' }, { status: 422, statusText: 'x' });
    fixture.detectChanges();
    expect(dialog()!.querySelector('#fecha-error')?.textContent).toContain('domingo o festivo');
  });

  it('is read-only for the doctor', () => {
    const { root } = setup([ITEM], { id: 'd1', nombre: 'Doctora A', rol: 'DOCTOR', consultorio: 'A' });
    expect(root.querySelector('.new-block')).toBeNull();
    expect(root.querySelector('tr[data-exception="e1"] button')).toBeNull();
  });
});
