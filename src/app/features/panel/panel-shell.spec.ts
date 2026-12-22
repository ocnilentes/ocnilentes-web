import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PanelUser } from '../../panel/panel.models';
import { SessionStore } from '../../panel/session.store';
import { PanelShell } from './panel-shell';

@Component({ template: '' })
class Blank {}

describe('PanelShell', () => {
  afterEach(() => sessionStorage.clear());

  async function setup(usuario: PanelUser) {
    TestBed.configureTestingModule({
      imports: [PanelShell],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'panel/login', component: Blank },
          { path: 'panel', component: PanelShell, children: [{ path: '**', component: Blank }] },
        ]),
      ],
    });
    TestBed.inject(SessionStore).set({ token: 't', usuario });
    const fixture = TestBed.createComponent(PanelShell);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const q = <T extends Element>(selector: string) => root.querySelector(selector) as T | null;
    return { fixture, root, q };
  }

  it('shows the greeting, the initials and only the modules of the role', async () => {
    const { root, q } = await setup({ id: '1', nombre: 'Gestión de órdenes', rol: 'GESTOR_ORDENES' });
    expect(q('.user-greeting')?.textContent).toContain('Hola, Gestión de órdenes');
    expect(q('.avatar')?.textContent?.trim()).toBe('GÓ');
    expect(q('.profile-role')?.textContent).toBe('Gestión de órdenes');
    const links = Array.from(root.querySelectorAll('nav[aria-label="Módulos"] a')).map((a) => a.textContent?.trim());
    expect(links).toEqual(['Órdenes']);
  });

  it('opens the user menu and closes it with Escape', async () => {
    const { fixture, q } = await setup({ id: '1', nombre: 'Administración', rol: 'ADMIN' });
    const button = q<HTMLButtonElement>('.user-button')!;
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(q('#user-menu-list')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(q('#user-menu-list')).toBeNull();
  });

  it('toggles the mobile drawer from the menu button', async () => {
    const { fixture, q } = await setup({ id: '1', nombre: 'Recepción', rol: 'RECEPCION' });
    const menu = q<HTMLButtonElement>('.menu-button')!;
    expect(menu.getAttribute('aria-controls')).toBe('panel-nav');
    menu.click();
    fixture.detectChanges();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(q('.workspace')?.classList.contains('drawer-open')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('logs out from the user menu', async () => {
    const { fixture, q } = await setup({ id: '1', nombre: 'Administración', rol: 'ADMIN' });
    q<HTMLButtonElement>('.user-button')!.click();
    fixture.detectChanges();
    q<HTMLButtonElement>('.dropdown-logout')!.click();
    await fixture.whenStable();
    expect(TestBed.inject(SessionStore).usuario()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/panel/login');
  });

  it('says clearly when the session is the offline example', async () => {
    const { q } = await setup({ id: '1', nombre: 'Recepción', rol: 'RECEPCION' });
    expect(q('.demo-banner')).toBeNull();
    TestBed.inject(SessionStore).set({ token: 'demo', usuario: { id: '1', nombre: 'Recepción', rol: 'RECEPCION' } });
    TestBed.tick();
    expect(q('.demo-banner')?.textContent).toContain('no hay conexión con el servidor');
  });

  it('shows Usuarios to SUPER_ADMIN with its own label', async () => {
    const { root, q } = await setup({ id: '1', nombre: 'Dueña', rol: 'SUPER_ADMIN' });
    expect(q('.profile-role')?.textContent).toBe('Super administración');
    const links = Array.from(root.querySelectorAll('nav[aria-label="Módulos"] a')).map((a) => a.textContent?.trim());
    expect(links).toEqual(['Citas', 'Bloqueos', 'Horarios', 'Órdenes', 'Usuarios', 'Vendedores', 'Reportes']);
  });

  it('shows no modules for an unknown role', async () => {
    const { root, q } = await setup({ id: '1', nombre: 'Nuevo', rol: 'SIN_ACCESO' });
    expect(q('.profile-role')?.textContent).toBe('Sin acceso');
    expect(root.querySelectorAll('nav[aria-label="Módulos"] a').length).toBe(0);
  });

  describe('cambiar mi contraseña', () => {
    async function openModal() {
      const ctx = await setup({ id: '1', nombre: 'Recepción', rol: 'RECEPCION' });
      ctx.q<HTMLButtonElement>('.user-button')!.click();
      ctx.fixture.detectChanges();
      ctx.q<HTMLButtonElement>('.dropdown-item')!.click();
      ctx.fixture.detectChanges();
      const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement | null;
      const type = (name: string, value: string) => {
        const input = dialog()!.querySelector(`input[name="${name}"]`) as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        ctx.fixture.detectChanges();
      };
      const press = (label: string) => {
        Array.from(dialog()!.querySelectorAll('button'))
          .find((b) => b.textContent?.trim() === label)!
          .click();
        ctx.fixture.detectChanges();
      };
      return { ...ctx, dialog, type, press, http: TestBed.inject(HttpTestingController) };
    }

    afterEach(() => (document.body.innerHTML = ''));

    it('sends current and new password to /auth/password', async () => {
      const { fixture, dialog, type, press, http } = await openModal();
      expect(dialog()?.textContent).toContain('Cambiar mi contraseña');
      type('actual', 'vieja123');
      type('nueva', 'nueva1234');
      type('confirmacion', 'nueva1234');
      press('Cambiar contraseña');
      const request = http.expectOne('/api/v1/auth/password');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ currentPassword: 'vieja123', newPassword: 'nueva1234' });
      request.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(dialog()?.textContent).toContain('Tu contraseña quedó cambiada');
      http.verify();
    });

    it('shows INVALID_CURRENT_PASSWORD on the current password field', async () => {
      const { fixture, dialog, type, press, http } = await openModal();
      type('actual', 'mala');
      type('nueva', 'nueva1234');
      type('confirmacion', 'nueva1234');
      press('Cambiar contraseña');
      http
        .expectOne('/api/v1/auth/password')
        .flush({ code: 'INVALID_CURRENT_PASSWORD', message: 'Wrong' }, { status: 422, statusText: 'Unprocessable Entity' });
      fixture.detectChanges();
      expect(dialog()!.querySelector('#actual-error')?.textContent).toContain('La contraseña actual no es correcta.');
      expect(dialog()!.querySelector('input[name="actual"]')?.getAttribute('aria-invalid')).toBe('true');
      http.verify();
    });

    it('checks length and confirmation before sending', async () => {
      const { dialog, type, press, http } = await openModal();
      type('nueva', 'corta');
      press('Cambiar contraseña');
      expect(dialog()!.textContent).toContain('Escribe tu contraseña actual.');
      expect(dialog()!.textContent).toContain('La contraseña debe tener de 8 a 72 caracteres.');
      http.expectNone('/api/v1/auth/password');
    });
  });
});
