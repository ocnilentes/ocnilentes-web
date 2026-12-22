import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PanelRole } from './panel.models';
import { homeRedirect, roleGuard } from './panel.guards';
import { SessionStore } from './session.store';

@Component({ template: '' })
class Blank {}

describe('panel guards', () => {
  afterEach(() => sessionStorage.clear());

  async function navigate(rol: PanelRole | null, url: string): Promise<string> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'panel/login', component: Blank },
          {
            path: 'panel',
            children: [
              { path: '', pathMatch: 'full', canActivate: [homeRedirect], component: Blank },
              { path: 'citas', canActivate: [roleGuard], component: Blank },
              { path: 'bloqueos', canActivate: [roleGuard], component: Blank },
              { path: 'horarios', canActivate: [roleGuard], component: Blank },
              { path: 'ordenes', canActivate: [roleGuard], component: Blank },
              { path: 'usuarios', canActivate: [roleGuard], component: Blank },
            ],
          },
        ]),
      ],
    });
    if (rol) {
      TestBed.inject(SessionStore).set({ token: 't', usuario: { id: '1', nombre: 'Prueba', rol } });
    }
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    return router.url;
  }

  it('opens /panel/usuarios for SUPER_ADMIN and ADMIN', async () => {
    expect(await navigate('SUPER_ADMIN', '/panel/usuarios')).toBe('/panel/usuarios');
    TestBed.resetTestingModule();
    expect(await navigate('ADMIN', '/panel/usuarios')).toBe('/panel/usuarios');
  });

  it('sends the other roles from /panel/usuarios to their first module', async () => {
    expect(await navigate('RECEPCION', '/panel/usuarios')).toBe('/panel/citas');
    TestBed.resetTestingModule();
    expect(await navigate('GESTOR_ORDENES', '/panel/usuarios')).toBe('/panel/ordenes');
    TestBed.resetTestingModule();
    expect(await navigate('DOCTOR', '/panel/usuarios')).toBe('/panel/citas');
  });

  it('opens /panel/horarios for reception, not for orders', async () => {
    expect(await navigate('RECEPCION', '/panel/horarios')).toBe('/panel/horarios');
    TestBed.resetTestingModule();
    expect(await navigate('GESTOR_ORDENES', '/panel/horarios')).toBe('/panel/ordenes');
  });

  it('opens /panel/bloqueos for reception and the doctor, not for orders', async () => {
    expect(await navigate('RECEPCION', '/panel/bloqueos')).toBe('/panel/bloqueos');
    TestBed.resetTestingModule();
    expect(await navigate('DOCTOR', '/panel/bloqueos')).toBe('/panel/bloqueos');
    TestBed.resetTestingModule();
    expect(await navigate('GESTOR_ORDENES', '/panel/bloqueos')).toBe('/panel/ordenes');
  });

  it('sends a guest to the login', async () => {
    expect(await navigate(null, '/panel/usuarios')).toBe('/panel/login');
  });

  it('keeps an unknown role on the panel home instead of looping', async () => {
    expect(await navigate('SIN_ACCESO', '/panel/citas')).toBe('/panel');
  });

  it('lets SUPER_ADMIN open appointments and orders', async () => {
    expect(await navigate('SUPER_ADMIN', '/panel/ordenes')).toBe('/panel/ordenes');
    TestBed.resetTestingModule();
    expect(await navigate('SUPER_ADMIN', '/panel')).toBe('/panel/citas');
  });
});
