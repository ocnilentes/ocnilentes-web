import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { PanelUser } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';

describe('PanelReportes', () => {
  afterEach(() => sessionStorage.clear());

  async function setup(usuario: PanelUser) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter(routes)],
    });
    TestBed.inject(SessionStore).set({ token: 't', usuario });
    const harness = await RouterTestingHarness.create();
    return { harness, router: TestBed.inject(Router) };
  }

  it('opens Comisiones as the first tab of Reportes', async () => {
    const { harness, router } = await setup({ id: '1', nombre: 'Administración', rol: 'ADMIN' });
    await harness.navigateByUrl('/panel/reportes');
    expect(router.url).toBe('/panel/reportes/comisiones');
    harness.detectChanges();
    await harness.fixture.whenStable();
    const tabs = Array.from(harness.routeNativeElement!.ownerDocument.querySelectorAll('nav[aria-label="Reportes"] a'));
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['Comisiones', 'Asistencia']);
    expect(tabs[0].getAttribute('aria-current')).toBe('page');
  });

  it('sends the old Comisiones address to the new one', async () => {
    const { harness, router } = await setup({ id: '1', nombre: 'Dueña', rol: 'SUPER_ADMIN' });
    await harness.navigateByUrl('/panel/comisiones');
    expect(router.url).toBe('/panel/reportes/comisiones');
  });

  it('keeps Reportes closed to the order manager', async () => {
    const { harness, router } = await setup({ id: '1', nombre: 'Gestión de órdenes', rol: 'GESTOR_ORDENES' });
    await harness.navigateByUrl('/panel/reportes/comisiones');
    expect(router.url).toBe('/panel/ordenes');
  });
});
