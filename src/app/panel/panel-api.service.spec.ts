import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { apiErrorMessage, serverUnavailable } from './auth.interceptor';
import { PanelApi } from './panel-api.service';
import { Appointment, LabOrder, LoginResponse, PublicOrderStatus } from './panel.models';

describe('PanelApi · contrato de Agendify', () => {
  let api: PanelApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(PanelApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('logs in with username/password and maps the role to the panel names', () => {
    let result: LoginResponse | undefined;
    api.login('reception', 'secreta').subscribe((r) => (result = r));
    const request = http.expectOne('/api/v1/auth/login');
    expect(request.request.body).toEqual({ username: 'reception', password: 'secreta' });
    request.flush({ token: 't', user: { id: 'u1', name: 'Recepción', role: 'RECEPTIONIST' } });
    expect(result).toEqual({ token: 't', usuario: { id: 'u1', nombre: 'Recepción', rol: 'RECEPCION' } });
  });

  it('lists, creates, edits and resets users on /panel/users', () => {
    let list: unknown;
    api.users().subscribe((u) => (list = u));
    http
      .expectOne('/api/v1/panel/users')
      .flush([{ id: 'u1', username: 'root', name: 'Dueña', role: 'SUPER_ADMIN', active: true }]);
    expect(list).toEqual([{ id: 'u1', usuario: 'root', nombre: 'Dueña', rol: 'SUPER_ADMIN', activo: true }]);

    api.createUser({ usuario: 'ana', contrasena: 'secreta123', nombre: 'Ana', rol: 'ADMIN' }).subscribe();
    const create = http.expectOne((r) => r.url === '/api/v1/panel/users' && r.method === 'POST');
    expect(create.request.body).toEqual({ username: 'ana', password: 'secreta123', name: 'Ana', role: 'ADMIN', office: null });
    create.flush({ id: 'u2', username: 'ana', name: 'Ana', role: 'ADMIN', active: true });

    api.updateUser('u2', { activo: false }).subscribe();
    const patch = http.expectOne('/api/v1/panel/users/u2');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ active: false });
    patch.flush({ id: 'u2', username: 'ana', name: 'Ana', role: 'ADMIN', active: false });

    api.resetUserPassword('u2', 'otra12345').subscribe();
    const reset = http.expectOne('/api/v1/panel/users/u2/password');
    expect(reset.request.body).toEqual({ password: 'otra12345' });
    reset.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('translates the new user error codes', () => {
    const error = (code: string, status = 422) => new HttpErrorResponse({ status, error: { code, message: 'English' } });
    expect(apiErrorMessage(error('USERNAME_TAKEN', 409), 'x')).toBe('Ese usuario ya existe. Elige otro.');
    expect(apiErrorMessage(error('CANNOT_CHANGE_OWN_ACCESS'), 'x')).toBe('No puedes cambiar tu propio rol ni desactivarte.');
    expect(apiErrorMessage(error('USER_NOT_FOUND', 404), 'x')).toContain('Ese usuario ya no existe');
    expect(apiErrorMessage(error('FORBIDDEN', 403), 'x')).toBe('No tienes permiso para esta acción.');
    for (const code of ['INVALID_USERNAME', 'INVALID_PASSWORD', 'INVALID_NAME', 'OFFICE_REQUIRED', 'LAST_SUPER_ADMIN', 'INVALID_CURRENT_PASSWORD']) {
      expect(apiErrorMessage(error(code), 'sin traducir')).not.toBe('sin traducir');
    }
  });

  it('maps DOCTOR office and ORDER_MANAGER on /auth/me', () => {
    const users: unknown[] = [];
    api.me().subscribe((u) => users.push(u));
    http.expectOne('/api/v1/auth/me').flush({ id: 'd', name: 'Doctora A', role: 'DOCTOR', office: 'A' });
    api.me().subscribe((u) => users.push(u));
    http.expectOne('/api/v1/auth/me').flush({ id: 'g', name: 'Órdenes', role: 'ORDER_MANAGER' });
    expect(users).toEqual([
      { id: 'd', nombre: 'Doctora A', rol: 'DOCTOR', consultorio: 'A' },
      { id: 'g', nombre: 'Órdenes', rol: 'GESTOR_ORDENES' },
    ]);
  });

  it('reads appointments with office and shows the phone without the 57 prefix', () => {
    let citas: Appointment[] = [];
    api.appointments({ from: '2026-12-02', to: '2026-12-02', consultorio: 'B' }).subscribe((c) => (citas = c));
    const request = http.expectOne((r) => r.url === '/api/v1/panel/appointments');
    expect(request.request.params.get('office')).toBe('B');
    expect(request.request.params.get('from')).toBe('2026-12-02');
    request.flush([
      {
        id: 'c1', date: '2026-12-02', time: '08:20', office: 'B', patientName: 'Ana', documentNumber: '1000000001',
        phone: '573001112233', notes: null, attendance: 'LLEGO', origin: 'BOT',
      },
    ]);
    expect(citas).toEqual([
      {
        id: 'c1', fecha: '2026-12-02', hora: '08:20', consultorio: 'B', nombre: 'Ana', cedula: '1000000001',
        telefono: '3001112233', observacion: '', asistencia: 'LLEGO', origen: 'BOT',
      },
    ]);
  });

  it('creates and updates appointments with the English field names', () => {
    const datos = { nombre: 'Ana', cedula: '123456', telefono: '3001112233', observacion: 'x', asistencia: null };
    api.createAppointment({ ...datos, fecha: '2026-12-02', hora: '08:40', consultorio: 'A' }).subscribe();
    const create = http.expectOne('/api/v1/panel/appointments');
    expect(create.request.body).toEqual({
      date: '2026-12-02', time: '08:40', office: 'A',
      patientName: 'Ana', documentNumber: '123456', phone: '3001112233', notes: 'x', attendance: null,
    });
    create.flush({});
    api.updateAppointment('c1', datos).subscribe();
    const update = http.expectOne('/api/v1/panel/appointments/c1');
    expect(update.request.method).toBe('PATCH');
    expect(update.request.body).toEqual({
      patientName: 'Ana', documentNumber: '123456', phone: '3001112233', notes: 'x', attendance: null,
    });
    update.flush({});
  });

  it('looks a patient up by document in the body, never in the URL', () => {
    const answers: unknown[] = [];
    const lookup = (body: object) => {
      api.lookupPatient('1012345678').subscribe((r) => answers.push(r));
      const request = http.expectOne('/api/v1/panel/patients/lookup');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ documentNumber: '1012345678' });
      request.flush(body);
    };
    lookup({ found: true, patientName: 'Ana Pérez', phone: '573001234567' });
    lookup({ found: true, patientName: 'Ana Pérez', phone: null });
    lookup({ found: false, patientName: null, phone: null });
    expect(answers).toEqual([
      { encontrado: true, nombre: 'Ana Pérez', telefono: '3001234567' },
      { encontrado: true, nombre: 'Ana Pérez', telefono: '' },
      { encontrado: false, nombre: '', telefono: '' },
    ]);
  });

  it('asks orders by arrival day and maps READY to LISTA', () => {
    let ordenes: LabOrder[] = [];
    api.orders({ from: '2026-12-01', q: ' ana ', estado: 'LISTA' }).subscribe((o) => (ordenes = o));
    const request = http.expectOne((r) => r.url === '/api/v1/panel/orders');
    const params = request.request.params;
    expect([params.get('from'), params.get('to'), params.get('dateType'), params.get('q'), params.get('status')])
      .toEqual(['2026-12-01', '2026-12-01', 'ARRIVAL', 'ana', 'READY']);
    request.flush([
      {
        id: 'o1', orderNumber: 'OC-7', laboratory: 'Lab', saleDate: '2026-11-28', arrivalDate: '2026-12-01',
        patientName: 'Ana', phone: '573001112233', lensType: 'Mono', cost: 1000, price: 3000, profit: 2000, status: 'READY',
      },
    ]);
    expect(ordenes[0]).toMatchObject({ numeroOrden: 'OC-7', casilla: '', estado: 'LISTA', utilidad: 2000, telefono: '3001112233' });
  });

  it('sends Finalizar to /arrivals and the delivery as status DELIVERED', () => {
    let recibidas = 0;
    const orden = {
      numeroOrden: 'OC-1', laboratorio: 'Lab', fechaVenta: '2026-11-30', nombrePaciente: 'Ana',
      telefono: '3001112233', tipoLente: 'Monofocal', costo: 80000, precio: 150000, casilla: '4',
    };
    let avisos: unknown;
    api.arriveOrders([orden]).subscribe((r) => {
      recibidas = r.recibidas;
      avisos = r.avisos;
    });
    const arrivals = http.expectOne('/api/v1/panel/orders/arrivals');
    expect(arrivals.request.body).toEqual({
      orders: [{
        orderNumber: 'OC-1', laboratory: 'Lab', saleDate: '2026-11-30', patientName: 'Ana', phone: '3001112233',
        lensType: 'Monofocal', cost: 80000, price: 150000, storageSlot: '4',
      }],
    });
    arrivals.flush({ received: 1, noticeStatus: 'SCHEDULED', noticesAt: '2026-12-07T08:00:00' });
    expect(recibidas).toBe(1);
    expect(avisos).toEqual({ estado: 'PROGRAMADOS', en: '2026-12-07T08:00:00' });

    // Un servidor que todavía no informa los avisos.
    api.arriveOrders([orden]).subscribe((r) => (avisos = r.avisos));
    http.expectOne('/api/v1/panel/orders/arrivals').flush({ received: 1 });
    expect(avisos).toEqual({ estado: 'DESCONOCIDO', en: null });

    // Todas entregadas: no hay a quién avisar.
    let entregadas = -1;
    api.arriveOrders([{ ...orden, estado: 'ENTREGADA' }]).subscribe((r) => {
      avisos = r.avisos;
      entregadas = r.entregadas;
    });
    const delivered = http.expectOne('/api/v1/panel/orders/arrivals');
    expect(delivered.request.body.orders[0]).toMatchObject({ status: 'DELIVERED' });
    delivered.flush({ received: 1, delivered: 1, noticeStatus: 'NONE', noticesAt: null });
    expect(avisos).toEqual({ estado: 'NINGUNO', en: null });
    expect(entregadas).toBe(1);

    api.updateOrder('o1', { estado: 'ENTREGADA' }).subscribe();
    const patch = http.expectOne('/api/v1/panel/orders/o1');
    expect(patch.request.body).toEqual({ status: 'DELIVERED' });
    patch.flush({ id: 'o1', orderNumber: 'OC-1', status: 'DELIVERED' });
  });

  it('ignores the English message of the public lookup', () => {
    const answers: PublicOrderStatus[] = [];
    api.publicOrder('oc 7').subscribe((r) => answers.push(r));
    http.expectOne('/api/v1/public/orders/oc%207').flush({ status: null, message: 'Still at the lab or does not exist.' });
    api.publicOrder('OC-8').subscribe((r) => answers.push(r));
    http.expectOne('/api/v1/public/orders/OC-8').flush({ status: 'DELIVERED' });
    expect(answers).toEqual([{ estado: null }, { estado: 'ENTREGADA' }]);
  });
});

describe('errores de Agendify', () => {
  const error = (status: number, body: unknown, headers?: HttpHeaders) =>
    new HttpErrorResponse({ status, error: body, headers });

  it('translates by code and never shows the English message', () => {
    expect(apiErrorMessage(error(409, { code: 'SLOT_TAKEN', message: 'Slot taken' }), 'x')).toContain('ya está ocupada');
    expect(apiErrorMessage(error(422, { code: 'WHO_KNOWS', message: 'English' }), 'Respaldo')).toBe('Respaldo');
  });

  it('names the failing order of a batch', () => {
    expect(apiErrorMessage(error(409, { code: 'DUPLICATE_ORDER_NUMBER', details: { index: 1, orderNumber: 'OC-8' } }), 'x'))
      .toMatch(/^Orden OC-8: /);
    expect(apiErrorMessage(error(422, { code: 'INVALID_AMOUNT', details: { index: 2 } }), 'x')).toMatch(/^Orden 3 de la hoja: /);
  });

  it('tells how long to wait when rate limited', () => {
    const limited = error(429, { code: 'RATE_LIMITED' }, new HttpHeaders({ 'Retry-After': '30' }));
    expect(apiErrorMessage(limited, 'x')).toContain('Espera 30 segundos');
  });

  it('enters example mode only when Agendify did not answer', () => {
    expect(serverUnavailable(error(0, null))).toBe(true);
    expect(serverUnavailable(error(504, 'proxy error'))).toBe(true);
    expect(serverUnavailable(error(404, null))).toBe(true);
    expect(serverUnavailable(error(404, { code: 'ORDER_NOT_FOUND' }))).toBe(false);
    expect(serverUnavailable(error(500, { code: 'INTERNAL_ERROR' }))).toBe(false);
    expect(serverUnavailable(error(422, { code: 'PAST_DATE' }))).toBe(false);
  });
});
