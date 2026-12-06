import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PanelLogin } from './panel-login';

@Component({ template: '' })
class Blank {}

describe('PanelLogin', () => {
  let http: HttpTestingController;

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  async function setup() {
    TestBed.configureTestingModule({
      imports: [PanelLogin],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: 'panel', component: Blank }, { path: '**', component: Blank }]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PanelLogin);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const input = (name: string) => root.querySelector(`[formcontrolname="${name}"]`) as HTMLInputElement;
    const type = (name: string, value: string) => {
      input(name).value = value;
      input(name).dispatchEvent(new Event('input'));
    };
    const submit = () => {
      (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      fixture.detectChanges();
    };
    return { fixture, root, input, type, submit };
  }

  it('has a single h1 and the brand logo', async () => {
    const { root } = await setup();
    expect(root.querySelectorAll('h1').length).toBe(1);
    expect(root.querySelector('app-brand-logo')).not.toBeNull();
  });

  it('shows and hides the password', async () => {
    const { fixture, root, input } = await setup();
    const reveal = root.querySelector('.reveal') as HTMLButtonElement;
    expect(input('contrasena').type).toBe('password');
    expect(reveal.getAttribute('aria-pressed')).toBe('false');
    reveal.click();
    fixture.detectChanges();
    expect(input('contrasena').type).toBe('text');
    expect(reveal.getAttribute('aria-pressed')).toBe('true');
  });

  it('marks empty fields instead of sending the form', async () => {
    const { root, input, submit } = await setup();
    submit();
    expect(input('usuario').getAttribute('aria-invalid')).toBe('true');
    expect(root.querySelector('#usuario-error')?.textContent).toContain('Escribe tu usuario.');
    http.expectNone('/api/v1/auth/login');
  });

  it('shows the 401 message and enters /panel on success', async () => {
    const { fixture, root, type, submit } = await setup();
    type('usuario', 'ana');
    type('contrasena', 'mala');
    submit();
    http
      .expectOne('/api/v1/auth/login')
      .flush({ code: 'INVALID_CREDENTIALS', message: 'Invalid' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Revisa el usuario y la contraseña.');

    type('contrasena', 'buena');
    submit();
    http
      .expectOne('/api/v1/auth/login')
      .flush({ token: 't', user: { id: '1', name: 'Ana', role: 'ADMIN' } });
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/panel');
  });
});
