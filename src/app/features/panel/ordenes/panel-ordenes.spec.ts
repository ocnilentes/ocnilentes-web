import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { bogotaToday } from '../../../panel/panel-access';
import { PanelOrdenes } from './panel-ordenes';

describe('PanelOrdenes · paso a entregada', () => {
  let http: HttpTestingController;

  // Forma en inglés que devuelve Agendify (docs/PANEL-API-CONTRACT.md).
  const orden = (status: 'READY' | 'DELIVERED' = 'READY') => ({
    id: 'o1',
    orderNumber: 'OC-7',
    laboratory: 'Lab',
    saleDate: bogotaToday(),
    arrivalDate: bogotaToday(),
    patientName: 'Ana Pérez',
    phone: '573001112233',
    lensType: 'Monofocal',
    cost: 1000,
    price: 3000,
    profit: 2000,
    storageSlot: '4',
    status,
  });

  const vendedores = [
    { id: 's-1', name: 'Carlos', storageSlot: '4', active: true },
    { id: 's-2', name: 'Laura', storageSlot: '9', active: true },
    { id: 's-3', name: 'Retirado', storageSlot: '5', active: false },
  ];

  /** Sin vendedores (por defecto) el diálogo no pide elegir y se envía solo el estado. */
  function setup(sellers: unknown[] = []) {
    TestBed.configureTestingModule({
      imports: [PanelOrdenes],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelOrdenes);
    document.body.appendChild(fixture.nativeElement);
    const list = http.expectOne((r) => r.url === '/api/v1/panel/orders' && r.method === 'GET');
    expect(list.request.params.get('from')).toBe(bogotaToday());
    expect(list.request.params.get('to')).toBe(bogotaToday());
    expect(list.request.params.get('dateType')).toBe('ARRIVAL');
    list.flush([orden()]);
    http.expectOne((r) => r.url === '/api/v1/panel/sellers' && r.method === 'GET').flush(sellers);
    fixture.detectChanges();
    // El encabezado pide los contadores de pendientes al crearse.
    for (const summary of http.match((r) => r.url.endsWith('/orders/summary'))) {
      summary.flush({ pending: 1, overdue: 0, overdueDays: 7, oldestPendingArrival: bogotaToday() });
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const group = () => root.querySelector('[role="group"][aria-label="Estado de la orden OC-7"]') as HTMLElement;
    const segment = (label: string) =>
      Array.from(group().querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
    const pressed = () => Array.from(group().querySelectorAll('button[aria-pressed="true"]')).map((b) => b.textContent?.trim());
    const dialog = () => root.querySelector('[role="dialog"]') as HTMLElement | null;
    const pick = (label: string) => {
      segment(label).click();
      fixture.detectChanges();
    };
    const press = (label: string) => {
      const button = Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
      button!.click();
      fixture.detectChanges();
    };
    return { fixture, segment, pressed, dialog, pick, press };
  }

  // Finalizar y entregar recargan los contadores del encabezado; aquí no importan.
  afterEach(() => {
    http.match((r) => r.url.endsWith('/orders/summary'));
    http.verify();
  });

  it('asks for confirmation and keeps LISTA when cancelled', () => {
    const { segment, pressed, dialog, pick, press } = setup();
    expect(pressed()).toEqual(['Lista']);
    pick('Entregada');
    expect(dialog()?.textContent).toContain('¿Marcar la orden OC-7 como entregada?');
    expect(pressed()).toEqual(['Lista']);
    press('Cancelar');
    expect(dialog()).toBeNull();
    expect(pressed()).toEqual(['Lista']);
    expect(segment('Entregada').disabled).toBe(false);
  });

  it('sends the PATCH on confirm and locks the row as ENTREGADA', () => {
    const { fixture, segment, pressed, dialog, pick, press } = setup();
    pick('Entregada');
    press('Sí, entregada');
    const request = http.expectOne('/api/v1/panel/orders/o1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ status: 'DELIVERED' });
    request.flush(orden('DELIVERED'));
    TestBed.tick();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
    expect(pressed()).toEqual(['Entregada']);
    expect(segment('Lista').disabled).toBe(true);
    expect(segment('Entregada').disabled).toBe(true);
  });

  it('shows the error modal with retry when the server rejects it', () => {
    const { dialog, pick, press } = setup();
    pick('Entregada');
    press('Sí, entregada');
    http
      .expectOne('/api/v1/panel/orders/o1')
      .flush(
        { code: 'INVALID_STATUS_TRANSITION', message: 'Cannot go back.' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    TestBed.tick();
    expect(dialog()?.textContent).toContain('Lo sentimos');
    expect(dialog()?.textContent).toContain('Una orden entregada no puede volver a «Lista».');
    expect(dialog()?.textContent).not.toContain('Cannot go back');
    press('Volver a intentar');
    http.expectOne('/api/v1/panel/orders/o1').flush(orden('DELIVERED'));
  });

  it('preselects the seller who owns the order slot and sends it with the delivery', () => {
    const { dialog, pick, press } = setup(vendedores);
    pick('Entregada');
    const select = dialog()!.querySelector('select') as HTMLSelectElement;
    // Solo vendedores activos.
    expect(Array.from(select.options).map((option) => option.value)).toEqual(['', '4', '9']);
    expect(select.value).toBe('4');
    select.value = '9';
    select.dispatchEvent(new Event('change'));
    press('Sí, entregada');
    const request = http.expectOne('/api/v1/panel/orders/o1');
    expect(request.request.body).toEqual({ status: 'DELIVERED', storageSlot: '9' });
    request.flush({ ...orden('DELIVERED'), storageSlot: '9' });
  });

  it('asks for a seller when nobody owns the order slot and keeps the dialog on UNKNOWN_SLOT', () => {
    const { fixture, dialog, pick, press } = setup([{ id: 's-2', name: 'Laura', storageSlot: '9', active: true }]);
    pick('Entregada');
    expect((dialog()!.querySelector('select') as HTMLSelectElement).value).toBe('');
    press('Sí, entregada');
    http.expectNone('/api/v1/panel/orders/o1');
    expect(dialog()?.textContent).toContain('Elige el vendedor que hizo la venta.');

    const select = dialog()!.querySelector('select') as HTMLSelectElement;
    select.value = '9';
    select.dispatchEvent(new Event('change'));
    press('Sí, entregada');
    http
      .expectOne('/api/v1/panel/orders/o1')
      .flush({ code: 'UNKNOWN_SLOT', message: 'No seller.' }, { status: 422, statusText: 'Unprocessable Entity' });
    TestBed.tick();
    fixture.detectChanges();
    expect(dialog()?.textContent).toContain('¿Marcar la orden OC-7 como entregada?');
    expect(dialog()?.textContent).toContain('Esa casilla no es de ningún vendedor activo.');
  });

  it('asks the server for the chosen day when the date changes', () => {
    const { fixture } = setup();
    const root = fixture.nativeElement as HTMLElement;
    const date = root.querySelector('input[type="date"]') as HTMLInputElement;
    date.value = '2026-11-20';
    date.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const request = http.expectOne((r) => r.url === '/api/v1/panel/orders');
    expect(request.request.params.get('from')).toBe('2026-11-20');
    request.flush([]);
    fixture.detectChanges();
    expect(root.textContent).toContain('No hay órdenes ese día.');
  });

  it('shows the generic phrase when the search finds nothing', () => {
    const { fixture } = setup();
    const root = fixture.nativeElement as HTMLElement;
    const search = root.querySelector('input[type="search"]') as HTMLInputElement;
    search.value = 'no-existe';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('.empty-row')?.textContent).toContain('Sigue en el laboratorio o no existe');
  });

  it('opens the day of a pending order from the header, filtered by its number', () => {
    const { fixture } = setup();
    const root = fixture.nativeElement as HTMLElement;
    (root.querySelector('[data-stat="pendientes"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const pending = http.expectOne((r) => r.url === '/api/v1/panel/orders' && !r.params.has('from'));
    pending.flush([{ ...orden(), id: 'o9', orderNumber: 'OC-9', arrivalDate: '2026-11-20' }]);
    fixture.detectChanges();
    (root.querySelector('.results tbody button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const day = http.expectOne((r) => r.url === '/api/v1/panel/orders' && r.params.get('from') === '2026-11-20');
    day.flush([{ ...orden(), id: 'o9', orderNumber: 'OC-9', arrivalDate: '2026-11-20' }]);
    fixture.detectChanges();
    expect((root.querySelector('input[type="date"]') as HTMLInputElement).value).toBe('2026-11-20');
    expect((root.querySelector('.toolbar input[type="search"]') as HTMLInputElement).value).toBe('OC-9');
    expect(root.querySelector('[role="group"][aria-label="Estado de la orden OC-9"]')).not.toBeNull();
    expect(root.querySelector('.results')).toBeNull();
  });

  describe('hoja del día', () => {
    const draftRows = (root: HTMLElement) => root.querySelectorAll('tr.draft').length;

    it('starts with two blank rows and adds one when the last row gets data', () => {
      const { fixture } = setup();
      const root = fixture.nativeElement as HTMLElement;
      expect(draftRows(root)).toBe(2);
      const orden = (index: number) => root.querySelectorAll<HTMLInputElement>('tr.draft input[aria-label="Orden"]')[index];
      const write = (index: number, value: string) => {
        orden(index).value = value;
        orden(index).dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      write(0, 'OC-1');
      expect(draftRows(root)).toBe(2);
      write(1, 'OC-2');
      expect(draftRows(root)).toBe(3);
      write(1, 'OC-2B');
      expect(draftRows(root)).toBe(3);
    });

    it('tells the manager when the WhatsApp notices go out after finishing', () => {
      const { fixture, dialog, press } = setup();
      const root = fixture.nativeElement as HTMLElement;
      const fill = (label: string, value: string) => {
        const input = root.querySelector<HTMLInputElement>(`tr.draft input[aria-label="${label}"]`)!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      };
      fill('Orden', 'OC-9');
      fill('Laboratorio', 'Lab');
      fill('Fecha de venta', bogotaToday());
      fill('Paciente', 'Ana Pérez');
      fill('Teléfono', '3001112233');
      fill('Tipo de lente', 'Monofocal');
      fill('Precio', '3000');
      (Array.from(root.querySelectorAll('.sheet-actions button')).find(
        (b) => b.textContent?.trim() === 'Finalizar',
      ) as HTMLButtonElement).click();
      fixture.detectChanges();
      press('Finalizar');

      http.expectOne('/api/v1/panel/orders/arrivals').flush({
        received: 1,
        noticeStatus: 'SCHEDULED',
        noticesAt: '2026-12-07T08:00:00',
      });
      http.expectOne((r) => r.url === '/api/v1/panel/orders' && r.method === 'GET').flush([]);
      fixture.detectChanges();

      expect(dialog()?.textContent).toContain('recibirán el WhatsApp el lunes 7 de diciembre a las 8:00 a. m.');
    });

    function sheet() {
      const context = setup();
      const { fixture } = context;
      const root = fixture.nativeElement as HTMLElement;
      const field = (index: number, label: string) =>
        root.querySelectorAll<HTMLInputElement>(`tr.draft input[aria-label="${label}"]`)[index];
      const write = (index: number, label: string, value: string) => {
        const input = field(index, label);
        input.focus();
        input.value = value;
        input.dispatchEvent(new Event('input'));
        input.blur();
        fixture.detectChanges();
      };
      const fillRow = (index: number, numero: string) => {
        write(index, 'Orden', numero);
        write(index, 'Laboratorio', 'Lab');
        write(index, 'Fecha de venta', bogotaToday());
        write(index, 'Paciente', 'Ana Pérez');
        write(index, 'Teléfono', '3001112233');
        write(index, 'Tipo de lente', 'Monofocal');
        write(index, 'Precio', '3000');
      };
      const finish = () => {
        root.querySelector<HTMLButtonElement>('.sheet-actions .finish')!.click();
        fixture.detectChanges();
      };
      const sheetError = () => root.querySelector('.sheet-error')?.textContent?.trim();
      const invalid = () =>
        Array.from(root.querySelectorAll('tr.draft [aria-invalid="true"]')).map((i) => i.getAttribute('aria-label'));
      return { ...context, root, field, write, fillRow, finish, sheetError, invalid };
    }

    it('says next to "Finalizar" what is missing, focuses it and clears it once fixed', async () => {
      const { fixture, dialog, field, write, fillRow, finish, sheetError, invalid } = sheet();
      finish();
      expect(sheetError()).toBe('Agrega al menos una orden del día.');

      fillRow(0, 'OC-1');
      write(0, 'Fecha de venta', '');
      expect(sheetError()).toBe('');
      finish();
      await fixture.whenStable();
      expect(dialog()).toBeNull();
      expect(sheetError()).toBe('Fila 2 (orden OC-1): falta la fecha de venta.');
      expect(invalid()).toEqual(['Fecha de venta']);
      expect(document.activeElement).toBe(field(0, 'Fecha de venta'));

      write(0, 'Fecha de venta', bogotaToday());
      expect(sheetError()).toBe('');
      expect(invalid()).toEqual([]);
      finish();
      expect(dialog()?.textContent).toContain('¿Finalizar las órdenes de hoy?');
    });

    it('looks disabled until every started row is complete, but still answers the click', () => {
      const { root, dialog, write, fillRow, finish, sheetError } = sheet();
      const button = () => root.querySelector<HTMLButtonElement>('.finish')!;
      const gray = () => button().getAttribute('aria-disabled') === 'true';
      expect(gray()).toBe(true);
      expect(button().disabled).toBe(false);

      fillRow(0, 'OC-1');
      expect(gray()).toBe(false);
      write(1, 'Paciente', 'Luis');
      expect(gray()).toBe(true);
      expect(sheetError()).toBe('');
      finish();
      expect(dialog()).toBeNull();
      expect(sheetError()).toContain('Fila 3: faltan el número de orden');
      write(1, 'Paciente', '');
      expect(gray()).toBe(false);

      write(0, 'Teléfono', '123');
      expect(gray()).toBe(true);
      write(0, 'Teléfono', '3001112233');
      finish();
      expect(dialog()).not.toBeNull();
    });

    it('treats a half-typed date as a started row', () => {
      const { fixture, root, field, finish, sheetError } = sheet();
      const date = field(0, 'Fecha de venta');
      Object.defineProperty(date, 'validity', { configurable: true, value: { badInput: true } });
      date.dispatchEvent(new Event('keyup'));
      fixture.detectChanges();
      finish();
      expect(sheetError()).toContain('Fila 2: faltan');
      expect(root.querySelector('.row-number.has-issue')?.textContent).toBe('2');
    });

    it('numbers new rows after the saved ones and keeps the numbers while searching', () => {
      const { fixture, root } = sheet();
      const numbers = () => Array.from(root.querySelectorAll('td.row-number')).map((td) => td.textContent);
      expect(numbers()).toEqual(['1', '2', '3']);
      const search = root.querySelector('input[type="search"]') as HTMLInputElement;
      search.value = 'no-existe';
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(numbers()).toEqual(['2', '3']);
    });

    it('warns about a repeated order on leaving the field and blocks finishing', () => {
      const { fixture, dialog, root, field, write, fillRow, finish, sheetError, invalid } = sheet();
      fillRow(0, 'OC-1');
      const second = field(1, 'Orden');
      second.focus();
      second.value = 'oc-1';
      second.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(sheetError()).toBe('');
      second.blur();
      fixture.detectChanges();
      expect(root.querySelector('.cell-error')?.textContent).toBe('Ya la escribiste');
      expect(invalid()).toEqual(['Orden']);

      fillRow(1, 'oc-1');
      finish();
      expect(dialog()).toBeNull();
      expect(sheetError()).toBe('Fila 3 (orden oc-1): ya la escribiste en esta hoja.');

      // OC-7 ya está guardada hoy.
      write(1, 'Orden', 'OC-7');
      expect(root.querySelector('.cell-error')?.textContent).toBe('Ya está registrada');
      write(1, 'Orden', 'OC-2');
      expect(root.querySelector('.cell-error')).toBeNull();
      finish();
      expect(dialog()).not.toBeNull();
    });

    it('cleans the phone on leaving it so a number pasted twice shows whole', () => {
      const { field, write, fillRow, finish, sheetError } = sheet();
      fillRow(0, 'OC-0093');
      write(0, 'Teléfono', `3163352694${' '.repeat(300)}3163352694`);
      expect(field(0, 'Teléfono').value).toBe('31633526943163352694');
      finish();
      expect(sheetError()).toBe(
        'Fila 2 (orden OC-0093): el teléfono tiene 20 dígitos: un celular tiene 10 y empieza por 3, o lleva el indicativo del país.',
      );
      write(0, 'Teléfono', '316 335 2694');
      expect(field(0, 'Teléfono').value).toBe('3163352694');
      expect(sheetError()).toBe('');
    });

    it('suggests the usual order number format without blocking "Finalizar"', () => {
      const { fixture, root, dialog, field, fillRow, finish } = sheet();
      fillRow(0, 'OC-0112');
      fillRow(1, 'OC-0113');
      fillRow(2, 'OC.0114');
      const hint = () => root.querySelector<HTMLButtonElement>('.cell-hint');
      expect(hint()?.textContent?.trim()).toBe('¿Quisiste decir OC-0114?');
      expect(root.querySelector('.finish')?.getAttribute('aria-disabled')).toBeNull();
      hint()!.click();
      fixture.detectChanges();
      expect(field(2, 'Orden').value).toBe('OC-0114');
      expect(hint()).toBeNull();
      finish();
      expect(dialog()?.textContent).toContain('¿Finalizar las órdenes de hoy?');
    });

    it('removes a blank row at once, asks before removing one with data and renumbers', async () => {
      const { fixture, root, dialog, press, field, write, fillRow } = sheet();
      const numbers = () => Array.from(root.querySelectorAll('tr.draft td.row-number')).map((td) => td.textContent);
      const removeButtons = () => Array.from(root.querySelectorAll<HTMLButtonElement>('tr.draft .remove-row'));
      // La última fila vacía, donde se sigue escribiendo, no se puede quitar.
      expect(removeButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Quitar la fila 2']);

      fillRow(0, 'OC-1');
      fillRow(1, 'OC-2');
      write(2, 'Paciente', 'Luis');
      expect(numbers()).toEqual(['2', '3', '4', '5']);

      removeButtons()[0].click();
      fixture.detectChanges();
      expect(dialog()?.textContent).toContain('¿Quitar la fila 2?');
      expect(dialog()?.textContent).toContain('(orden OC-1)');
      press('Cancelar');
      expect(numbers()).toEqual(['2', '3', '4', '5']);

      removeButtons()[0].click();
      fixture.detectChanges();
      press('Quitar');
      await fixture.whenStable();
      expect(numbers()).toEqual(['2', '3', '4']);
      expect(field(0, 'Orden').value).toBe('OC-2');
      expect(document.activeElement).toBe(field(0, 'Orden'));

      write(1, 'Paciente', '');
      removeButtons()[1].click();
      fixture.detectChanges();
      expect(dialog()).toBeNull();
      expect(numbers()).toEqual(['2', '3']);

      removeButtons()[0].click();
      fixture.detectChanges();
      press('Quitar');
      expect(numbers()).toEqual(['2']);
      expect(removeButtons()).toEqual([]);
    });

    it('keeps "Agregar fila" next to "Finalizar" below the table and focuses the new row', async () => {
      const { fixture } = setup();
      const root = fixture.nativeElement as HTMLElement;
      const actions = Array.from(root.querySelectorAll('.sheet-actions button')).map((b) => b.textContent?.trim());
      expect(actions).toEqual(['Agregar fila', 'Finalizar']);
      (root.querySelector('.add-row') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(draftRows(root)).toBe(3);
      const inputs = root.querySelectorAll('tr.draft input[aria-label="Orden"]');
      expect(document.activeElement).toBe(inputs[inputs.length - 1]);
    });
  });
});
