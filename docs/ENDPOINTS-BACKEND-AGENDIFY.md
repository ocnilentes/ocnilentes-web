# Endpoints que faltan en Agendify para el panel de ocnilentes-web

> **Superado (2026-12-02).** Agendify ya implementó estos endpoints con nombres en inglés. El contrato
> vigente es `Agendify/docs/PANEL-API-CONTRACT.md`. El front ya lo consume: la traducción entre ese
> contrato y los modelos en español vive en `src/app/panel/panel-wire.ts` y `panel-api.service.ts`.
> Este documento queda como historial de la solicitud.

> Generado el 2026-12-02 a partir del código del front (`src/app/panel/panel-api.service.ts`,
> `panel.models.ts`, `auth.interceptor.ts`) y del estado actual de Agendify (`com.ocnilentes.mediagenda`).
> Contrato de referencia: `PLAN-ocnilentes-web.md` §11.5. Si este documento y el código del front
> difieren, manda el código del front.

## Resumen

| # | Método y ruta | Acceso | ¿Existe en Agendify? |
|---|---|---|---|
| 1 | `POST /api/v1/auth/login` | Público | No |
| 2 | `GET /api/v1/auth/me` | Autenticado | No |
| 3 | `GET /api/v1/panel/appointments?from&to&consultorio` | ADMIN, RECEPCION, DOCTOR | No |
| 4 | `POST /api/v1/panel/appointments` | ADMIN, RECEPCION | No |
| 5 | `PATCH /api/v1/panel/appointments/{id}` | ADMIN, RECEPCION | No |
| 6 | `DELETE /api/v1/panel/appointments/{id}` | ADMIN, RECEPCION | No |
| 7 | `GET /api/v1/panel/orders?q&estado` | ADMIN, GESTOR_ORDENES | No |
| 8 | `POST /api/v1/panel/orders/llegada` | ADMIN, GESTOR_ORDENES | No |
| 9 | `POST /api/v1/panel/orders` | ADMIN, GESTOR_ORDENES | No (el front no lo usa aún) |
| 10 | `PATCH /api/v1/panel/orders/{id}` | ADMIN, GESTOR_ORDENES | No |
| 11 | `GET /api/v1/public/orders/{numeroOrden}` | Público | No |

Hoy Agendify solo expone `health`, `whatsapp/webhook`, `messages`, `admin/appointments/sheets`,
`internal/attendance` e `internal/reminders`. No tiene Spring Security ni JWT en el `pom.xml`.

## Reglas generales

- **Base:** `/api/v1`. En desarrollo el front usa el proxy `/api → http://localhost:8080`.
- **Auth:** JWT en `Authorization: Bearer <token>`. Rutas públicas: `/auth/login` y `/public/**`.
- **Roles:** `ADMIN`, `DOCTOR`, `RECEPCION`, `GESTOR_ORDENES`. Rol equivocado → **403**.
  Token inválido o vencido → **401**: el front borra la sesión y manda al login.
- **Errores:** cuerpo JSON con `message` (o `mensaje`) **en español**. El front lo muestra tal cual.
  Encaja con el `ApiErrorResponse { code, message, timestamp, path }` que ya existe.
  Validación → **422**. Conflicto → **409**.
- **Fechas** `YYYY-MM-DD`, **horas** `HH:mm`, zona `America/Bogota`.
- **Dinero:** enteros en pesos colombianos (sin decimales).
- **Teléfono:** normalizado (reusar `WhatsappPhoneNormalizer`).
- **Ojo, 404 y 5xx:** el panel interpreta `0`, `404` y `>=500` en estas rutas como «servidor caído»
  y entra en **modo de ejemplo** con datos `demo-*`. No respondas 404 para «lista vacía»:
  devuelve `200 []`. Un `id` inexistente en PATCH/DELETE sí puede ser 404.
- **CORS:** solo si el front se sirve desde otro dominio. Con el proxy o el mismo dominio no hace falta.

---

## 1. Autenticación

### 1.1 `POST /api/v1/auth/login` · público

```json
// request
{ "usuario": "recepcion", "contrasena": "••••" }

// 200
{
  "token": "eyJ...",
  "usuario": { "id": "u-1", "nombre": "Recepción", "rol": "RECEPCION" }
}
```

- `usuario.consultorio` (`"A" | "B"`) es **obligatorio cuando `rol = DOCTOR`** y se omite en los demás.
- Credenciales malas → 401 con mensaje en español. Campos vacíos → 422.

### 1.2 `GET /api/v1/auth/me` · autenticado

Devuelve el mismo objeto `usuario` del login. Sin token o con token vencido → 401.

**Backend nuevo que esto implica:** tabla de usuarios del panel (usuario, hash de contraseña con
BCrypt, nombre, rol, consultorio opcional, activo). Migración `V5__panel_users.sql`. Spring Security
con JWT. No hay alta de usuarios en el front: créalos por migración o seed.

---

## 2. Citas (se apoya en la tabla `appointments` que ya existe)

Forma de la cita que espera el front:

```json
{
  "id": "c-1",
  "fecha": "2026-12-02",
  "hora": "08:20",
  "consultorio": "A",
  "nombre": "Ana Pérez",
  "cedula": "1000000001",
  "telefono": "3001112233",
  "observacion": "Control",
  "asistencia": "LLEGO",
  "origen": "MANUAL"
}
```

`asistencia`: `CONFIRMO | LLEGO | ASISTIO | NO_ASISTIO | CANCELO | null`. `origen`: `BOT | SHEET | MANUAL`.

**Cambios de modelo en Agendify:**
- Agregar `LLEGO` al enum `AttendanceStatus` (hoy: CONFIRMO, CANCELO, ASISTIO, NO_ASISTIO). Revisar el
  desplegable y la sincronización con Google Sheets, que hoy no conocen ese valor.
- Agregar la columna `observacion` a `appointments` (no existe).
- Mapear `patientName → nombre`, `phone → telefono`, `date → fecha`, `time → hora`, `origin → origen`.

### 2.1 `GET /api/v1/panel/appointments?from=YYYY-MM-DD&to=YYYY-MM-DD&consultorio=A`

- Roles: ADMIN, RECEPCION, DOCTOR. GESTOR_ORDENES → 403.
- Devuelve solo citas `SCHEDULED`, ordenadas por fecha y hora. Sin resultados → `200 []`.
- El front hoy pide un solo día (`from = to`).
- **Para DOCTOR el servidor fuerza su propio consultorio** e ignora el parámetro.

### 2.2 `POST /api/v1/panel/appointments` · ADMIN, RECEPCION

```json
{ "fecha": "2026-12-02", "hora": "08:40", "consultorio": "A",
  "nombre": "...", "cedula": "...", "telefono": "...", "observacion": "", "asistencia": null }
```

- Responde 201 con la cita creada y `origen = MANUAL`.
- **409** si la franja (fecha, hora, consultorio) está ocupada.
- **422** si la franja no existe en el horario (almuerzo, domingo, festivo o fuera de horario).
  Usar `ClinicSchedule` y los festivos que ya existen.
- **422** si la cédula ya tiene una cita ese día (el front lo valida también; el servidor manda).
- Validar nombre y cédula con `PatientNameValidator` y `CedulaValidator`.

### 2.3 `PATCH /api/v1/panel/appointments/{id}` · ADMIN, RECEPCION

```json
{ "nombre": "...", "cedula": "...", "telefono": "...", "observacion": "...", "asistencia": "ASISTIO" }
```

- Responde 200 con la cita actualizada. No cambia fecha, hora ni consultorio.
- Se envían siempre los cinco campos.

### 2.4 `DELETE /api/v1/panel/appointments/{id}` · ADMIN, RECEPCION

- Responde 204. El front lo llama cuando el usuario vacía la fila y guarda.
- Recomendación: marcar `CANCELLED` en vez de borrar, para no romper recordatorios ni el historial
  de eventos. El GET ya filtra por `SCHEDULED`.

### 2.5 `POST /api/v1/panel/patients/lookup` · ADMIN, RECEPCION

Agregado el 2026-12-21, ya con los nombres en inglés del contrato vigente. Al escribir la cédula en
la agenda, el panel autocompleta el nombre y el teléfono. Va por POST para que la cédula no quede en
la URL ni en los registros de acceso.

```json
// request
{ "documentNumber": "1012345678" }

// 200 · phone puede ser null
{ "found": true, "patientName": "Ana Pérez", "phone": "573001234567" }

// 200 · no registrado (no es 404)
{ "found": false, "patientName": null, "phone": null }
```

- 422 cédula inválida, 429 demasiadas consultas, 401, 403. Si falla, el panel deja escribir a mano.
- Guardar con la búsqueda pendiente la espera 2 s como máximo. Si nombre o teléfono no coinciden, el
  panel avisa y no guarda hasta que se pulse Guardar otra vez. Si falla o tarda más, guarda igual.

**Efectos laterales a decidir en el back:** si crear, editar o borrar desde el panel debe
sincronizarse con Google Sheets (`AppointmentSheetSyncService`) y con los recordatorios de WhatsApp.

---

## 3. Órdenes de laboratorio (módulo nuevo: no existe nada en Agendify)

Forma de la orden que espera el front:

```json
{
  "id": "o-1",
  "numeroOrden": "OC-7",
  "laboratorio": "Lab X",
  "fechaVenta": "2026-11-28",
  "fechaLlegada": "2026-12-02",
  "nombrePaciente": "Ana Pérez",
  "telefono": "3001112233",
  "tipoLente": "Monofocal",
  "costo": 1000,
  "precio": 3000,
  "utilidad": 2000,
  "casilla": "4",
  "estado": "LISTA"
}
```

- `estado`: solo `LISTA | ENTREGADA`. No existe `EN_LABORATORIO`.
- `utilidad = precio - costo`, **la calcula el servidor**.
- `fechaLlegada` = fecha de registro en Bogotá. La pone el servidor y no se edita.
- `numeroOrden` lo escribe el gestor (viene del laboratorio) y debe ser **único**.
- `laboratorio` es texto libre por ahora (sin catálogo).

**Backend nuevo:** tabla `lab_orders` con migración, entidad, repositorio y servicio. Índices
recomendados en `numero_orden` (único), `fecha_llegada` y `nombre_paciente`.

### 3.1 `GET /api/v1/panel/orders?q=&estado=` · ADMIN, GESTOR_ORDENES

- `q` (opcional): busca por número de orden, nombre del paciente o teléfono, sin distinguir
  mayúsculas ni tildes.
- `estado` (opcional): `LISTA` o `ENTREGADA`.
- Ordenar por `fechaLlegada` descendente. Sin resultados → `200 []`.
- **Hoy el front llama sin parámetros** y filtra por día y búsqueda en el navegador. Funciona
  mientras haya pocas órdenes. Sugerencia para después: un parámetro `fecha=YYYY-MM-DD` (o
  `from/to`) y paginación; avisar al front cuando exista para dejar de traer todo.

### 3.2 `POST /api/v1/panel/orders/llegada` · ADMIN, GESTOR_ORDENES

Es el botón «Finalizar» de la hoja del día.

```json
// request: sin estado ni fechaLlegada ni utilidad
{ "ordenes": [
  { "numeroOrden": "OC-8", "laboratorio": "Lab X", "fechaVenta": "2026-11-28",
    "nombrePaciente": "...", "telefono": "...", "tipoLente": "...",
    "costo": 1000, "precio": 3000, "casilla": "5" }
] }

// 200
{ "recibidas": 1 }
```

- Todas quedan `LISTA` con `fechaLlegada` = hoy.
- **Transaccional:** si una falla, no se guarda ninguna.
- **409** (o 422) si un `numeroOrden` ya existe o viene repetido en el lote; el mensaje debe decir
  cuál. El front lo muestra en el modal.
- Validar: campos obligatorios, `costo` y `precio` enteros ≥ 0, teléfono válido.
- **Gancho futuro:** aquí se dispara el aviso por WhatsApp «tu orden está lista». No se envía en
  esta fase, pero conviene dejar el evento listo.

### 3.3 `POST /api/v1/panel/orders` · ADMIN, GESTOR_ORDENES

- Alta individual con el mismo cuerpo de una orden del lote. Responde 201 con la orden.
- El front **todavía no lo usa** (solo usa `llegada`). Prioridad baja.

### 3.4 `PATCH /api/v1/panel/orders/{id}` · ADMIN, GESTOR_ORDENES

```json
{ "estado": "ENTREGADA" }   // o { "casilla": "7" }
```

- Solo se aceptan `casilla` y el paso `LISTA → ENTREGADA`. Cualquier otro campo → 422.
- **`ENTREGADA → LISTA` → 422** con mensaje en español. El front muestra el modal «Lo sentimos»
  con «Volver a intentar».
- Responde 200 con la orden actualizada.
- Guardar quién y cuándo la entregó (auditoría). Al entregar se corta el recordatorio.

---

## 4. Consulta pública

### 4.1 `GET /api/v1/public/orders/{numeroOrden}` · sin login

```json
// 200, orden encontrada
{ "estado": "LISTA" }          // o "ENTREGADA"

// 200, orden no encontrada
{ "estado": null, "mensaje": "Sigue en el laboratorio o no existe" }
```

- **No devolver** nombre, teléfono, cédula, precios ni casilla.
- Para un número inexistente responde `200` con el mismo cuerpo genérico, no 404, para no
  revelar si existe. (El front también tolera 404, pero el contrato es 200.)
- **Rate limit** por IP: evita que adivinen números de orden.

---

## Orden sugerido de implementación

1. Spring Security + JWT + tabla de usuarios → endpoints 1 y 2. Sin esto el panel sigue en modo demo.
2. Citas: `LLEGO`, `observacion` y endpoints 3–6 sobre la tabla `appointments`.
3. Órdenes: tabla `lab_orders` y endpoints 7, 8 y 10.
4. Consulta pública (11) con rate limit.
5. Alta individual de orden (9) y filtros por fecha o paginación en 7.

## Pendiente de decidir (back y negocio)

- Usuarios iniciales reales y cómo se cambian las contraseñas (no hay pantalla para eso).
- Si las citas del panel se sincronizan con Google Sheets y los recordatorios.
- Duración del token y si hay refresh (el front hoy no refresca: al vencer vuelve al login).
- Tratamiento de datos de salud y de menores (Ley 1581 de 2012) antes de publicar.
- Futuras funciones del plan de rediseño (p. ej. reporte mensual de órdenes) necesitarán
  endpoints propios. No están en esta lista.
