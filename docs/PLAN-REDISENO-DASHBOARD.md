# Plan: rediseño del dashboard del personal — Ocnilentes

Rama `Dashboard`. Generado a partir de `docs/PROMPT-REDISENO-DASHBOARD.md`.
**Estado (2026-12-01): aprobado. R1–R8 hechas. Rediseño completo; pendiente: commit y assets del diseñador.**
Decisiones tomadas: C1 el código manda (PLAN §11 actualizado) · C2 marca nueva en todo el sitio ·
C7/C8 ENTREGADA con confirmación y sin reversión; el borrador de orden ya no pide estado.

Línea base medida el 2026-12-01: `ng build` correcto; `ng test` → 6 archivos, 16 pruebas, todas en verde.

---

## 0. Hallazgo importante antes de empezar: el código va por delante del PLAN

El código del panel (cambios sin commit en la rama) ya no coincide con la sección 11 del
`PLAN-ocnilentes-web.md`. El rediseño debe respetar **lo que hace el código hoy**, no lo que dice
la sección 11:

| Tema | PLAN §11 | Código actual |
|---|---|---|
| Roles | ADMIN, DOCTOR, GESTOR_ORDENES | + `RECEPCION` (ve y **edita** Citas) |
| Citas | Solo lectura, sin crear ni editar | Grilla tipo Excel: ADMIN y RECEPCION crean, editan y borran (`POST/PATCH/DELETE /panel/appointments`) |
| Asistencia | CONFIRMO, CANCELO, ASISTIO, NO_ASISTIO | + `LLEGO`; editable con un select; columna `observacion` |
| Rango de citas | Hoy + control hasta hoy+4 | Botón «Hoy» + selector de fecha; días con marcador «DIA» y domingos cerrados |
| Órdenes: alta | Formulario sin estado, número generado por el servidor | Hoja diaria con filas borrador; el número **se escribe**; el borrador permite elegir estado |
| Órdenes: «completado» | — | Botón **Finalizar** → modal de confirmación → `POST /panel/orders/llegada` → modal «Quedaron listas para entregar» |
| Paso a entregada | PATCH | `select` por fila LISTA/ENTREGADA (sin confirmación) |

Consecuencias para este plan:
- La pregunta pendiente «¿la doctora puede marcar asistencia?» ya está resuelta en el código:
  **DOCTOR solo lee; ADMIN y RECEPCION editan**. El interruptor No/Sí del diseño no aplica tal cual
  a Citas porque la asistencia tiene 5 valores (ver §4).
- El «modal cuando el gestor da clic en completado o finalizado» **ya existe** (Finalizar). El
  rediseño lo convierte en el componente reutilizable y le añade un segundo uso: confirmar
  Entregada.
- **Acción recomendada (fuera de este rediseño):** actualizar la sección 11 del PLAN para reflejar
  el código, o confirmar cuál de los dos es el correcto. Lo marco como conflicto C1.

---

## a) Inventario de las capturas (`docs/diseño/`)

| Captura | Componentes | Estados visibles |
|---|---|---|
| `230352` Login (registro) | Logo arriba a la izquierda; titular grande + subtítulo; 4 campos con fondo gris y sin borde; ojo para mostrar contraseña; checkbox de términos; botón píldora azul a todo el ancho; separador «O continuar con»; 3 botones sociales circulares; enlace «Inicia sesión»; foto con esquinas redondeadas en la mitad derecha | Reposo |
| `230448` Visitas | **Barra superior**: logo, enlaces, campana con punto de aviso, botón «Hola, {nombre}» con flecha. **Barra lateral** (tarjeta): avatar circular con iniciales y botón «+», nombre, correo, 6 ítems con ícono, ítem activo con fondo azul y texto blanco, «Cerrar sesión» abajo en azul. **Contenido** (tarjeta): h1 «Visitas», selector desplegable arriba a la derecha, tabla con encabezado gris de esquinas redondeadas y columna ordenable (flecha), filas separadas por línea, interruptor segmentado No/Sí, paginación (Anterior · números · … · Siguiente) | Fila Sí (Sí resaltado), fila No (No resaltado); página actual resaltada |
| `230503` Modal de éxito | Fondo desenfocado y oscurecido; tarjeta blanca de esquinas grandes; ícono de insignia con check en azul; título en 2 líneas ExtraBold; texto gris; 2 botones píldora (secundario con borde y principal relleno) | Éxito |
| `230508` Modal de peligro | Igual, ícono de papelera en rojo; botón principal = Cancelar (relleno), destructivo con borde | Peligro (la acción segura va destacada) |
| `230516` Modal de error | Ícono de cara triste en rojo; «Lo sentimos»; botón secundario Cancelar y principal ancho «Volver a intentar» | Error con reintento |

Lo que **no** se copia: logo y nombre milloft, enlaces Blog/Contáctanos/Sobre nosotros, registro,
login social, términos, foto del edificio, textos inmobiliarios, correo en la tabla, botón «+» del
avatar (no hay foto de perfil).

---

## b) Diseño → archivo actual → cambio → esfuerzo

| # | Elemento del diseño | Archivo actual | Cambio propuesto | Esf. |
|---|---|---|---|---|
| 1 | Tokens de marca | `src/styles.css` (`:root` con `--action #3157e8`, Segoe UI) | Reemplazar por los tokens de §c; cargar Montserrat autoalojada | M |
| 2 | Barra superior | — (no existe) | Nueva `panel-topbar` dentro de `panel-shell.html`: logo Ocnilentes, nombre del módulo en móvil, botón «Hola, {nombre}» con menú (Cerrar sesión). Campana: **no** en esta fase (sin notificaciones reales, ver C4) | M |
| 3 | Barra lateral | `features/panel/panel-shell.html/.ts` (ya es colapsable, con íconos) | Conservar la lógica de colapso; restilizar como tarjeta: avatar con iniciales (calculadas de `usuario.nombre`), nombre, rol, ítems con ícono, activo en `--brand-blue`, «Cerrar sesión» abajo. En móvil, cajón deslizable abierto desde la barra superior | M |
| 4 | Menú de inicio | `features/panel/home/panel-home.html` | Tarjetas grandes por módulo (ícono, título, una línea de ayuda) en vez de enlaces sueltos | S |
| 5 | Login | `features/panel/login/panel-login.html/.ts` | Diseño partido. Izquierda: logo, h1 «Ingreso del personal», subtítulo, Usuario, Contraseña con botón de mostrar/ocultar, botón píldora «Entrar», enlace «Consultar una orden». Derecha (≥ 960 px): panel `--brand-deep` con forma decorativa del isotipo, eslogan y OCNI. Se mantiene el aviso de cuentas demo, más discreto | M |
| 6 | Tabla tipo «Visitas» en Citas | `features/panel/citas/panel-citas.html` (`table.agenda`, ~150 líneas) | Encabezado gris redondeado, filas con separador, tipografía de la marca, colores de asistencia como **etiqueta** (lectura) o **select con estilo de píldora** (edición). Se conserva la grilla por horas, el almuerzo y el marcador de día. **Sin paginación** (ver C3) | L |
| 7 | Selector de la esquina | `card-tools` en Citas (Hoy + fecha + consultorio) | Agrupar en una barra de filtros con el estilo del desplegable del diseño; el selector de consultorio solo para quien no es DOCTOR (ya es así) | S |
| 8 | Tabla en Órdenes | `features/panel/ordenes/panel-ordenes.html` (`table.sheet-table`) | Mismo estilo de tabla que Citas. Columna Estado: **interruptor segmentado «Lista / Entregada»** en lugar del `select` | M |
| 9 | Interruptor No/Sí | — | Nuevo componente `segmented-toggle` (botones con `aria-pressed`, navegable por teclado). Al pasar a Entregada abre el modal de confirmación; ENTREGADA queda bloqueada (no se revierte desde la UI) | M |
| 10 | Modal (3 variantes) | Modal en línea dentro de `panel-ordenes.html` + estilos `.modal*` en `styles.css` | Nuevo `src/app/panel/ui/panel-modal.ts`: variantes `success`, `danger`, `error`; entradas título, texto, textos de los botones; salidas confirmar/cancelar; foco atrapado, Esc, devolución del foco, `role="dialog"` + `aria-modal` + `aria-labelledby/-describedby`. Migrar Finalizar (confirm + done) y añadir confirmar Entregada | M |
| 11 | Modal de error | Errores en línea (`.notice` + «Reintentar») | Usar variante `error` solo para fallos de **acciones** (guardar, finalizar, entregar). Los fallos al **cargar** la lista siguen en línea con «Reintentar», porque un modal al entrar bloquea la pantalla | S |
| 12 | Estados vacíos | Textos sueltos (`No hay órdenes ese día.`, etc.) | Bloque vacío con pose de OCNI pequeña + texto (sin cambiar las frases) | S |
| 13 | Consulta pública | `features/estado-orden/*` | Fuera de este rediseño (es pública). Solo hereda tokens y fuente. Revisar en una fase aparte | — |

---

## c) Tokens finales

Se definen en **`src/styles.css`** (`:root`), porque hoy el panel y la consulta pública comparten
esa hoja y el sitio público aún no tiene estilos propios. Si más adelante el sitio público se
rediseña con el Anexo B, se moverán a `src/styles/tokens.css` e importarán ambos.

**Recomendación: aplicar la marca nueva en todo el sitio**, no solo en el panel. El Anexo B
proponía otra paleta para la misma marca; mantener dos sería incoherente. Ver C2.

```css
:root {
  /* Marca (docs/marca/MARCA.md) */
  --brand-navy: #071656;
  --brand-deep: #132795;
  --brand-blue: #2d68f9;
  --brand-cyan: #00b1e5;
  --brand-aqua: #4dfff6;
  --brand-bg: #f3f9ff;
  --brand-on-dark: #f3faff;
  --grad-blue: linear-gradient(135deg, #2d68f9, #142796);
  --grad-cyan: linear-gradient(135deg, #00b1e5, #4dfff6);

  /* Semánticos (los componentes usan solo estos) */
  --text: var(--brand-navy);
  --muted: #4a5578;          /* verificar ≥ 4.5:1 sobre --brand-bg y blanco */
  --bg: var(--brand-bg);
  --surface: #ffffff;
  --line: #e2e9f5;
  --field: #eef3fb;          /* campos con fondo, sin borde, como el diseño */
  --action: var(--brand-blue);
  --action-hover: var(--brand-deep);
  --action-text: #ffffff;
  --focus: var(--brand-blue);
  --danger: #c43d3d;         /* ícono papelera/cara triste del diseño; verificar contraste */
  --success: #1f8a5b;

  /* Estados de asistencia (fondos suaves + texto oscuro, nunca solo color) */
  --tone-confirmo: #e6efff;
  --tone-llego: #fff4d6;
  --tone-asistio: #e3f6ec;
  --tone-no-asistio: #fde8e8;
  --tone-cancelo: #eef0f4;

  /* Forma */
  --radius-sm: 0.75rem;
  --radius: 1.25rem;
  --radius-lg: 1.75rem;
  --radius-pill: 999px;
  --shadow: 0 16px 40px rgba(7, 22, 86, 0.08);

  /* Tipografía */
  --font: 'Montserrat', system-ui, sans-serif;
}
```

Fuente: Montserrat autoalojada en `public/fonts/` (woff2: 400, 600, 700, 800, subconjunto latino),
declarada con `@font-face` y `font-display: swap`. Hoy no se carga (el sitio usa Segoe UI).

Reglas de contraste (AA):
- Texto: `--brand-navy` o `--muted` sobre claro; blanco o `--brand-on-dark` sobre `--brand-deep`/`--brand-navy`.
- `--brand-blue` vale para botones y texto de enlaces (~4.7:1 con blanco).
- `--brand-cyan` y `--brand-aqua`: **nunca** texto sobre claro. Solo decoración, o texto sobre oscuro.
- Los estados de asistencia y de orden llevan siempre texto, no solo color.

---

## d) Assets

| Asset | Estado | Acción |
|---|---|---|
| `docs/marca/isotipo.png` | Utilizable en prototipo; fuente de 180 px, se pixela por encima de ~64 px | Usar a ≤ 40 px en barra superior y lateral. `TODO(pending)`: **SVG del isotipo** al diseñador |
| Logotipo «Ocnilentes» | No necesita imagen | Componente `brand-logo` con texto en Montserrat ExtraBold («Ocni» navy/blanco + «lentes» cian) + isotipo + eslogan opcional. En fondo claro, «lentes» cian es decorativo del logo (marca registrada, excepción de contraste aceptada por WCAG para logotipos) |
| `docs/marca/ocni-mascota.png` (1536×1024, 2,3 MB, 15 poses) | No usable tal cual: pesado y con halo en los bordes | Prototipo: recortar 4 poses (bienvenida/pulgar, doctor con tabla, pensativo «?», sorprendido) a WebP de ~240 px, < 30 KB cada una, en `public/panel/ocni/`. `TODO(pending)`: **poses individuales en PNG/WebP limpias** al diseñador |
| Formas decorativas de las esquinas | No extraídas | Rehacer en CSS/SVG con `--grad-blue` y `--grad-cyan` (no se necesita imagen) |
| Montserrat | No está en el repo | Descargar los woff2 (licencia OFL) a `public/fonts/` |
| Íconos (campana, ojo, check, papelera, cara triste, flechas) | Parte ya en SVG en línea (shell) | Mantener SVG en línea de trazo 1,8 px; sin librería de íconos |
| `logo-*-referencia.png` | Solo referencia | No se publican |

---

## e) Conflictos y recomendaciones

| # | Conflicto | Recomendación |
|---|---|---|
| C1 | PLAN §11 contradice el código (RECEPCION, citas editables, LLEGO, número de orden escrito, `/orders/llegada`) | Rediseñar sobre el comportamiento del **código**. Actualizar el PLAN §11 en un commit aparte de documentación. Confirmar con el equipo de Agendify que esos endpoints existirán |
| C2 | Anexo B (paleta anterior) vs. rebranding | Marca nueva en todo el sitio. Conservar del Anexo B las reglas de accesibilidad y la lista de «qué no hacer». Marcar el Anexo B §B.4 «Color» como superado |
| C3 | El diseño pagina la tabla; Citas es una grilla por horas de un día | **Sin paginación** en Citas (las franjas del día caben en una pantalla con desplazamiento). En Órdenes tampoco por ahora: es una hoja diaria. La paginación queda para la vista histórica/reportes |
| C4 | Campana con aviso en la barra superior | No mostrarla hasta tener notificaciones reales (p. ej. órdenes LISTA sin recoger, idea F2). Un ícono sin función confunde |
| C5 | Interruptor No/Sí vs. asistencia de 5 valores | En Citas: select con forma de píldora y color por estado, no interruptor. El interruptor solo en Órdenes (2 estados) |
| C6 | Modal de peligro destaca «Cancelar» y deja la acción destructiva con borde | Mantener ese patrón (seguro por defecto). Uso futuro: borrar cita (`deleteAppointment` ya existe) |
| C7 | Paso a ENTREGADA hoy no pide confirmación y el select permite volver a LISTA | Confirmar con modal y no permitir revertir desde la UI (coherente con el recordatorio de WhatsApp). Si se necesita revertir, solo ADMIN, en una fase futura |
| C8 | El borrador de orden deja elegir estado; PLAN dice que el alta no pide estado | Seguir el código (al finalizar quedan LISTA). Recomiendo quitar el select de estado del borrador porque «Finalizar» ya las deja LISTA. **Requiere tu confirmación** |
| C9 | OCNI es una mascota divertida; el panel es una herramienta sobria | OCNI solo en login, modales y estados vacíos, a tamaño pequeño. Nunca en tablas ni formularios |
| C10 | El diseño muestra el correo del usuario en la barra lateral | Mostrar el **rol** en su lugar; el panel no tiene correo |
| C11 | Datos de contacto del PDF vs. `src/app/brands/ocnilentes.ts` | Ese archivo **no existe** todavía en el repo. No usar los datos del PDF en el panel; quedan para el sitio público tras verificarlos |

---

## f) Fases de implementación

Cada fase termina con `ng build` + `ng test` en verde y una revisión visual en 375 px y 1280 px.

| Fase | Contenido | Archivos | Pruebas nuevas |
|---|---|---|---|
| **R1. Base de marca** ✅ | Tokens de §c, Montserrat autoalojada, estilos base (botón píldora, campo, tarjeta, foco). Sin cambiar estructura | `src/styles.css`, `public/fonts/*`, `src/index.html` | — (verificación visual + contraste) |
| **R2. Logo y assets** ✅ | Componente `brand-logo`; isotipo; 4 poses de OCNI recortadas a WebP | `src/app/panel/ui/brand-logo.ts`, `public/panel/*` | Render del logo con y sin eslogan |
| **R3. Modal reutilizable** ✅ | `panel-modal` con 3 variantes y accesibilidad; migrar el modal de Finalizar sin cambiar su comportamiento | `src/app/panel/ui/panel-modal.ts`, `panel-ordenes.*` | Esc cierra, foco atrapado y devuelto, variantes con su ícono |
| **R4. Shell** ✅ | Barra superior + barra lateral tipo tarjeta con avatar de iniciales; cajón en móvil; menú de inicio en tarjetas | `panel-shell.*`, `panel-home.*`, `styles.css` | Iniciales a partir del nombre; módulos por rol (las de `panel-access.spec` deben seguir pasando) |
| **R5. Login** ✅ | Diseño partido, mostrar/ocultar contraseña, panel de marca con OCNI | `panel-login.*` | Mostrar/ocultar cambia `type` y `aria-pressed` |
| **R6. Tabla de Citas** ✅ | Nuevo estilo de tabla, barra de filtros, píldoras de asistencia, estados vacío y error | `panel-citas.html`, `styles.css` | — (lógica sin cambios; las pruebas de `appointment-schedule` siguen en verde) |
| **R7. Órdenes** ✅ | Tabla nueva, `segmented-toggle` Lista/Entregada, modal de confirmar Entregada, modal de error en acciones | `panel-ordenes.*`, `src/app/panel/ui/segmented-toggle.ts` | Pasar a Entregada pide confirmación; cancelar deja LISTA; ENTREGADA queda bloqueada |
| **R8. QA** ✅ | Recorrido por los 4 roles con las cuentas demo, teclado, lector de pantalla básico, Lighthouse de accesibilidad ≥ 95 | — | — |

Orden sugerido: R1 → R2 → R3 → R4 → R5 → R6 → R7 → R8. R5 y R6 pueden ir en paralelo después de R4.

---

## g) Funcionalidades nuevas propuestas (solo propuesta)

| # | Idea | Valor | Rol | Endpoints nuevos (Agendify) | Esf. | Privacidad |
|---|---|---|---|---|---|---|
| **F1** | **Reporte mensual de órdenes** (obligatoria): cantidad, ventas, costo, utilidad; por laboratorio y por tipo de lente; entregadas vs. pendientes; comparación con el mes anterior; exportar CSV y PDF. Nueva opción «Reportes» en la barra lateral | Ver la rentabilidad y qué laboratorio conviene; base para decisiones de compra | ADMIN | `GET /panel/reports/orders?month=YYYY-MM` (solo agregados); `GET /panel/reports/orders.csv?month=` | M (UI) + M (API) | Bajo si el reporte solo lleva **agregados**. El CSV de detalle sí lleva nombre y teléfono: limitarlo a ADMIN, registrar quién lo descarga y avisarlo en la política de datos |
| F2 | **Órdenes listas sin recoger** más de N días, con contador en la campana | Menos lentes olvidados en el local; da función real a la campana | ADMIN, GESTOR | `GET /panel/orders?estado=LISTA&olderThan=N` | S | Bajo (mismos datos que ya ve el rol) |
| F3 | **Resumen del día** en el inicio: citas de hoy por consultorio, llegados, órdenes listas y entregadas | Vista rápida al entrar | Todos (según rol) | `GET /panel/summary?date=` | S | Bajo (solo conteos) |
| F4 | **Indicadores de asistencia**: % asistió / no asistió / canceló por consultorio y mes | Medir ausencias y ajustar la agenda o los recordatorios | ADMIN | `GET /panel/reports/attendance?month=` | M | Bajo con agregados |
| F5 | **Historial de cambios** de cada orden (quién la creó, quién la marcó Entregada y cuándo) | Aclarar reclamos; control interno | ADMIN | `GET /panel/orders/{id}/history` + guardar auditoría | M | Medio: guarda actividad del personal; informarlo |
| F6 | **Plantilla y envío del aviso por WhatsApp** desde el panel cuando la orden queda LISTA, con OCNI como imagen del canal | Cierra el ciclo que el código ya prepara | GESTOR | Integración de WhatsApp Business (ya prevista) | L | **Alto**: tratamiento de datos de contacto y salud; requiere autorización del paciente y revisión legal (Ley 1581/2012) |
| F7 | **Búsqueda global** (cédula, teléfono, número de orden) desde la barra superior | Atender más rápido en mostrador | ADMIN, RECEPCION, GESTOR | `GET /panel/search?q=` respetando permisos por rol | M | Medio: cruza citas y órdenes; el servidor debe filtrar por rol |
| F8 | **Borrar cita con confirmación** usando el modal de peligro | Ya existe `deleteAppointment` sin UI | ADMIN, RECEPCION | Ninguno | S | Bajo |

Recomendación de orden: F1 → F2 → F3 (alto valor, poco riesgo), después F8 y F4. F6 solo tras
la validación legal que ya pide el PLAN §11.1.

---

## Decisiones que necesito de ti para empezar

1. **C1**: ¿confirmas que el código actual (RECEPCION, citas editables, número de orden escrito)
   es lo vigente y que actualizo la sección 11 del PLAN?
2. **C2**: ¿aplico la marca nueva en todo el sitio o solo en el panel?
3. **C7/C8**: ¿bloqueo la vuelta de Entregada a Lista y quito el estado del borrador de orden?
4. ¿Apruebas empezar por **R1–R3**?

---

## Resultado de QA (R8, 2026-12-02)

Herramienta: Chrome headless + axe-core 4 (reglas WCAG 2.0/2.1 A y AA + buenas prácticas), el mismo
motor que usa Lighthouse para accesibilidad, corrido **dentro** de las pantallas con sesión iniciada.
`ng test`: 41 pruebas en verde. `ng build`: sin avisos.

**42/42 verificaciones correctas:**
- axe sin violaciones en: inicio, consulta de orden, login (escritorio y móvil), Citas (admin,
  doctora, recepción), Órdenes (gestor), modal de entrega, panel móvil y cajón lateral abierto.
- Roles: cada uno entra a su primer módulo, ve solo sus módulos, tiene un único `h1` y es devuelto
  si abre la ruta de otro rol. Doctora sin edición; recepción con edición.
- Teclado: orden de tabulación lógico (logo → usuario → barra lateral → filtros → tabla), foco
  visible, Enter en «Entregada» abre el modal, foco inicial en la acción principal, Tab atrapado
  en el modal, Esc cierra y el foco vuelve al interruptor. Esc cierra el cajón móvil.
- Móvil (390 px): sin desborde horizontal de la página; las tablas desplazan dentro de su marco.
- Sin errores de consola.

**Corregido durante QA:**
- La tabla de solo lectura (doctora) no se podía desplazar con teclado → contenedor con
  `tabindex="0"`, `role="region"` y nombre.
- En móvil el botón de usuario quedaba sin nombre accesible → el saludo se oculta solo visualmente.

**Excepción aceptada:** «lentes» del logotipo en `#00B1E5` sobre fondo claro no cumple 4,5:1, pero
WCAG 1.4.3 exime el texto que forma parte de un logotipo. Se excluye de la auditoría solo ese
elemento. El cian no se usa como texto en ningún otro lugar.

**Pendiente (no bloquea):**
- `TODO(pending)` SVG del isotipo y poses individuales de OCNI (diseñador).
- Tablas en móvil: siguen con desplazamiento horizontal (decisión consciente, ver R6).
- Lector de pantalla real (NVDA/VoiceOver): no probado; axe cubre roles, nombres y ARIA.
