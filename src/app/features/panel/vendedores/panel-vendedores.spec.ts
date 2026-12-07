import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PanelVendedores } from './panel-vendedores';

// Forma en inglés que devuelve Agendify (docs/PANEL-API-CONTRACT.md, sección Sellers).
const CARLOS = { id: 's-1', name: 'Carlos', storageSlot: '4', active: true };
const LAURA = { id: 's-2', name: 'Laura', storageSlot: '9', active: false };

describe('PanelVendedores', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
    document.body.innerHTML = '';
  });

  function setup(list: unknown[]) {
    TestBed.configureTestingModule({
      imports: [PanelVendedores],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelVendedores);
    document.body.appendChild(fixture.nativeElement);
    http.expectOne((r) => r.url === '/api/v1/panel/sellers' && r.method === 'GET').flush(list);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const render = () => fixture.detectChanges();
    const row = (slot: string) => root.querySelector(`tr[data-seller="${slot}"]`) as HTMLTableRowElement;
    const rowButton = (slot: string, label: string) =>
      Array.from(row(slot).querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
    const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
    const press = (label: string) => {
      Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!.click();
      render();
    };
    const type = (name: string, value: string) => {
      const field = dialog()!.querySelector(`[name="${name}"]`) as HTMLInputElement;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      render();
    };
    return { root, render, row, rowButton, dialog, press, type };
  }

  it('lists sellers with their slot and state', () => {
    const { row } = setup([CARLOS, LAURA]);
    expect(row('4').textContent).toContain('Carlos');
    expect(row('4').textContent).toContain('Activo');
    expect(row('9').classList).toContain('is-inactive');
  });

  it('creates a seller and shows the server error for a taken slot', () => {
    const { root, render, dialog, press, type } = setup([CARLOS]);
    (Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.includes('Nuevo vendedor')) as HTMLButtonElement).click();
    render();

    press('Registrar');
    expect(dialog()?.textContent).toContain('Escribe el nombre y la casilla del vendedor.');

    type('nombre', ' Pedro ');
    type('casilla', '4');
    press('Registrar');
    const taken = http.expectOne((r) => r.url === '/api/v1/panel/sellers' && r.method === 'POST');
    expect(taken.request.body).toEqual({ name: 'Pedro', storageSlot: '4' });
    taken.flush({ code: 'SELLER_SLOT_TAKEN', message: 'Taken.' }, { status: 409, statusText: 'Conflict' });
    render();
    expect(dialog()?.textContent).toContain('Esa casilla ya es de otro vendedor activo.');

    type('casilla', '5');
    press('Registrar');
    http
      .expectOne((r) => r.url === '/api/v1/panel/sellers' && r.method === 'POST')
      .flush({ id: 's-3', name: 'Pedro', storageSlot: '5', active: true });
    render();
    expect(dialog()).toBeNull();
    expect(root.querySelector('tr[data-seller="5"]')?.textContent).toContain('Pedro');
    expect(root.textContent).toContain('Pedro quedó registrado con la casilla 5.');
  });

  it('deactivates a seller after confirming', () => {
    const { row, rowButton, render, dialog, press } = setup([CARLOS]);
    rowButton('4', 'Desactivar').click();
    render();
    expect(dialog()?.textContent).toContain('¿Desactivar a Carlos?');
    press('Desactivar');
    const request = http.expectOne('/api/v1/panel/sellers/s-1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ active: false });
    request.flush({ ...CARLOS, active: false });
    render();
    expect(row('4').textContent).toContain('Inactivo');
  });
});
