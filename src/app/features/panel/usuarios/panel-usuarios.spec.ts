import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PanelUser } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';
import { PanelUsuarios } from './panel-usuarios';

// Forma en inglés que devuelve Agendify (docs/PANEL-API-CONTRACT.md, sección Users).
const ROOT = { id: 's1', username: 'root', name: 'Dueña', role: 'SUPER_ADMIN', active: true };
const ADMIN = { id: 'a1', username: 'admin', name: 'Admin', role: 'ADMIN', active: true };
const ANA = { id: 'u1', username: 'ana', name: 'Ana', role: 'RECEPTIONIST', active: true };
const DOC = { id: 'u2', username: 'doc', name: 'Doctora', role: 'DOCTOR', office: 'A', active: true };

describe('PanelUsuarios', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  function setup(usuario: PanelUser, list: unknown[] | 'offline') {
    TestBed.configureTestingModule({
      imports: [PanelUsuarios],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).set({ token: 't', usuario });
    const fixture = TestBed.createComponent(PanelUsuarios);
    document.body.appendChild(fixture.nativeElement);
    const request = http.expectOne((r) => r.url === '/api/v1/panel/users' && r.method === 'GET');
    if (list === 'offline') {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush(list);
    }
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const render = () => fixture.detectChanges();
    const row = (username: string) => root.querySelector(`tr[data-user="${username}"]`) as HTMLTableRowElement;
    const rowButton = (username: string, label: string) =>
      Array.from(row(username).querySelectorAll('button')).find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
    const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
    const press = (label: string) => {
      const button = Array.from(dialog()!.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
      button!.click();
      render();
    };
    const type = (name: string, value: string) => {
      const field = dialog()!.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement;
      field.value = value;
      field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
      render();
    };
    const roleOptions = () =>
      Array.from(dialog()!.querySelectorAll<HTMLOptionElement>('select[name="rol"] option'))
        .filter((o) => !o.disabled)
        .map((o) => o.textContent?.trim());
    return { fixture, root, render, row, rowButton, dialog, press, type, roleOptions };
  }

  const superAdmin: PanelUser = { id: 's1', nombre: 'Dueña', rol: 'SUPER_ADMIN' };
  const admin: PanelUser = { id: 'a1', nombre: 'Admin', rol: 'ADMIN' };

  it('lists the users with role, office and status', () => {
    const { row } = setup(superAdmin, [ADMIN, ANA, DOC, { ...ROOT }]);
    expect(row('doc').textContent).toContain('Doctora');
    expect(row('doc').textContent).toContain('Consultorio A');
    expect(row('ana').textContent).toContain('Recepción');
    expect(row('ana').textContent).toContain('Activo');
    expect(row('root').textContent).toContain('Super administración');
    expect(row('root').textContent).toContain('(tú)');
  });

  it('disables deactivate and password reset on the own row', () => {
    const { rowButton } = setup(superAdmin, [ROOT, ANA]);
    expect(rowButton('root', 'Desactivar').disabled).toBe(true);
    expect(rowButton('root', 'Restablecer contraseña').disabled).toBe(true);
    expect(rowButton('root', 'Editar').disabled).toBe(false);
    expect(rowButton('ana', 'Desactivar').disabled).toBe(false);
  });

  it('does not let the super admin change their own role', () => {
    const { rowButton, render, dialog } = setup(superAdmin, [ROOT]);
    rowButton('root', 'Editar').click();
    render();
    const select = dialog()!.querySelector('select[name="rol"]') as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(dialog()!.textContent).toContain('No puedes cambiar tu propio rol.');
  });

  it('creates a doctor: office appears only for Doctor and the payload uses English names', () => {
    const { root, render, dialog, press, type, row } = setup(superAdmin, [ROOT]);
    (root.querySelector('.new-user') as HTMLButtonElement).click();
    render();
    expect(dialog()!.textContent).toContain('Nuevo usuario');
    expect(document.activeElement?.getAttribute('name')).toBe('usuario');
    expect(dialog()!.querySelector('[name="consultorio"]')).toBeNull();
    type('usuario', 'Ana.Doc');
    type('nombre', 'Ana Doctora');
    type('rol', 'DOCTOR');
    expect(dialog()!.querySelector('[name="consultorio"]')).not.toBeNull();
    type('consultorio', 'B');
    type('contrasena', 'secreta123');
    type('confirmacion', 'secreta123');
    press('Crear usuario');
    const request = http.expectOne((r) => r.url === '/api/v1/panel/users' && r.method === 'POST');
    expect(request.request.body).toEqual({
      username: 'ana.doc',
      password: 'secreta123',
      name: 'Ana Doctora',
      role: 'DOCTOR',
      office: 'B',
    });
    request.flush({ id: 'n1', username: 'ana.doc', name: 'Ana Doctora', role: 'DOCTOR', office: 'B', active: true }, { status: 201, statusText: 'Created' });
    render();
    expect(dialog()).toBeNull();
    expect(row('ana.doc').textContent).toContain('Consultorio B');
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Ana Doctora ya puede ingresar');
  });

  it('validates on the client before sending', () => {
    const { root, render, dialog, press, type } = setup(superAdmin, [ROOT]);
    (root.querySelector('.new-user') as HTMLButtonElement).click();
    render();
    type('usuario', 'a b');
    type('rol', 'RECEPCION');
    type('contrasena', 'corta');
    press('Crear usuario');
    const text = dialog()!.textContent ?? '';
    expect(text).toContain('Usa de 3 a 60 caracteres');
    expect(text).toContain('Escribe el nombre.');
    expect(text).toContain('La contraseña debe tener de 8 a 72 caracteres.');
    http.expectNone('/api/v1/panel/users');
  });

  it('shows USERNAME_TAKEN under the username field', () => {
    const { root, render, dialog, press, type } = setup(superAdmin, [ROOT]);
    (root.querySelector('.new-user') as HTMLButtonElement).click();
    render();
    type('usuario', 'ana');
    type('nombre', 'Ana');
    type('rol', 'RECEPCION');
    type('contrasena', 'secreta123');
    type('confirmacion', 'secreta123');
    press('Crear usuario');
    http
      .expectOne((r) => r.method === 'POST')
      .flush({ code: 'USERNAME_TAKEN', message: 'Username taken' }, { status: 409, statusText: 'Conflict' });
    render();
    const error = dialog()!.querySelector('#usuario-error');
    expect(error?.textContent).toContain('Ese usuario ya existe.');
    expect(dialog()!.textContent).not.toContain('Username taken');
  });

  it('offers ADMIN only reception, doctor and orders, and locks admin rows', () => {
    const { root, render, roleOptions, rowButton } = setup(admin, [ADMIN, ANA]);
    expect(rowButton('admin', 'Editar').disabled).toBe(true);
    expect(rowButton('admin', 'Desactivar').disabled).toBe(true);
    (root.querySelector('.new-user') as HTMLButtonElement).click();
    render();
    expect(roleOptions()).toEqual(['Recepción', 'Doctora', 'Gestión de órdenes']);
  });

  it('offers SUPER_ADMIN every role', () => {
    const { root, render, roleOptions } = setup(superAdmin, [ROOT]);
    (root.querySelector('.new-user') as HTMLButtonElement).click();
    render();
    expect(roleOptions()).toEqual(['Super administración', 'Administración', 'Recepción', 'Doctora', 'Gestión de órdenes']);
  });

  it('warns that a role change signs the user out and sends the PATCH', () => {
    const { rowButton, render, dialog, press, type, row } = setup(admin, [ADMIN, ANA]);
    rowButton('ana', 'Editar').click();
    render();
    expect(dialog()!.textContent).not.toContain('deberá volver a iniciar sesión');
    type('rol', 'GESTOR_ORDENES');
    expect(dialog()!.textContent).toContain('Al cambiar el rol, Ana deberá volver a iniciar sesión.');
    press('Guardar cambios');
    const request = http.expectOne('/api/v1/panel/users/u1');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ role: 'ORDER_MANAGER' });
    request.flush({ ...ANA, role: 'ORDER_MANAGER' });
    render();
    expect(dialog()).toBeNull();
    expect(row('ana').textContent).toContain('Gestión de órdenes');
  });

  it('asks before deactivating, warns about the sign-out and marks the row inactive', () => {
    const { rowButton, render, dialog, press, row } = setup(admin, [ADMIN, ANA]);
    rowButton('ana', 'Desactivar').click();
    render();
    expect(dialog()!.textContent).toContain('¿Desactivar a Ana?');
    expect(dialog()!.textContent).toContain('Ana deberá volver a iniciar sesión');
    press('Cancelar');
    expect(dialog()).toBeNull();
    http.expectNone('/api/v1/panel/users/u1');

    rowButton('ana', 'Desactivar').click();
    render();
    press('Desactivar');
    const request = http.expectOne('/api/v1/panel/users/u1');
    expect(request.request.body).toEqual({ active: false });
    request.flush({ ...ANA, active: false });
    render();
    expect(row('ana').textContent).toContain('Inactivo');
    expect(rowButton('ana', 'Activar')).toBeTruthy();
  });

  it('shows a server rule error in the confirmation', () => {
    const { rowButton, render, dialog, press } = setup(superAdmin, [ROOT, { ...ROOT, id: 's2', username: 'root2', name: 'Otra' }]);
    rowButton('root2', 'Desactivar').click();
    render();
    press('Desactivar');
    http
      .expectOne('/api/v1/panel/users/s2')
      .flush({ code: 'LAST_SUPER_ADMIN', message: 'Last' }, { status: 422, statusText: 'Unprocessable Entity' });
    render();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain(
      'Debe quedar al menos un usuario de super administración activo.',
    );
  });

  it('resets another user password after checking the confirmation', () => {
    const { rowButton, render, dialog, press, type } = setup(admin, [ADMIN, ANA]);
    rowButton('ana', 'Restablecer contraseña').click();
    render();
    type('contrasena', 'nueva1234');
    type('confirmacion', 'otra12345');
    press('Cambiar contraseña');
    expect(dialog()!.textContent).toContain('Las contraseñas no coinciden.');
    http.expectNone('/api/v1/panel/users/u1/password');
    type('confirmacion', 'nueva1234');
    press('Cambiar contraseña');
    const request = http.expectOne('/api/v1/panel/users/u1/password');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ password: 'nueva1234' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    render();
    expect(dialog()).toBeNull();
  });

  it('shows an example list without server and keeps changes local', () => {
    const { root, rowButton, render, press, row } = setup(admin, 'offline');
    expect(root.textContent).toContain('Sin conexión se muestra un ejemplo');
    expect(row('superadmin')).toBeNull();
    expect(row('recepcion')).not.toBeNull();
    rowButton('recepcion', 'Desactivar').click();
    render();
    press('Desactivar');
    http.expectNone('/api/v1/panel/users/demo-recepcion');
    expect(row('recepcion').textContent).toContain('Inactivo');
  });
});
