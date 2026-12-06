# Plan de implementación: Directorio de Ópticas (MVP) — Ocnilentes

> Documento para Cursor. Léelo completo antes de escribir código. Sigue las fases en orden y no avances a la siguiente sin cumplir los criterios de aceptación de la actual.

---

## 0. Reglas de trabajo para el agente (leer primero)

1. **No inventes datos del negocio.** Si un dato está marcado `PENDIENTE`, déjalo como `TODO(pending)` en el código y en `docs/PENDIENTES.md`. Nunca lo rellenes con texto supuesto.
2. **No uses imágenes de terceros** (Google, Maps, bancos de imágenes sin licencia). Usa placeholders hasta recibir las fotos del cliente.
3. **Ningún nombre de servicio, horario, dirección, teléfono ni FAQ va escrito a mano en plantillas o componentes.** Todo sale de la configuración de la marca (`src/app/brands/`).
4. **Un solo código, varias marcas.** Una plantilla de página que se "viste" con la config de cada marca (theming).
5. **Nada de secretos en el repositorio.** El repo es público (requisito de GitHub Pages gratis). Sin claves, tokens ni URLs internas.
6. Verifica en la **documentación oficial de Angular** la configuración de SSR/prerender para la versión que instales. Ha cambiado entre versiones y lo descrito aquí es conceptual.
7. TypeScript en modo `strict`. Componentes *standalone*. Sin librerías de UI pesadas (no Material/PrimeNG en el MVP). Estilos con CSS/SCSS y variables CSS.
8. Commits pequeños y descriptivos (Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`).
9. Todo texto visible en **español (Colombia)**.
10. Antes de cerrar cada fase, ejecuta build y tests, y confirma los criterios de aceptación.

---

## 1. Contexto y objetivo

El cliente tiene un grupo de ópticas con **nombres distintos** en ciudades distintas:

| Óptica | Ciudad | Estado en el MVP |
|---|---|---|
| **Ocnilentes** | Cali | **Activa** (única con contenido) |
| Óptica 2 | Popayán | Futura (sin nombre definido) |
| Óptica 3 | Tuluá | Futura (sin nombre definido) |
| Óptica 4 | Villavicencio | Futura (sin nombre definido) |

**Objetivo del MVP:** un sitio web estático que funcione como **directorio de ópticas** en la raíz (`/`) y una **página completa e independiente por óptica** (`/:brand`). Hoy solo Ocnilentes tiene contenido; las otras tres se activan después cambiando un campo de configuración, **sin reescribir código**.

**Objetivo secundario:** facilitar que al buscar "Ocnilentes" en Google aparezca su página (SEO local básico).

### Fuera de alcance del MVP (no implementar)

- Dashboard de doctoras / login / pacientes dentro del MVP público (la fase 7 solo reserva `/panel`). La especificación para construirlo está en la sección 11 y se implementa en la rama `Dashboard`.
- Compra de dominio propio.
- Agendamiento con formulario o integración con API Java. El MVP agenda la **cita visual** por WhatsApp.
- Flujo automatizado de agendamiento de **terapias (ortóptica)**: no existe aún en el backend. El MVP solo **muestra** información y horarios de la terapia; no la agenda.
- Analítica o cookies de terceros.
- Blog o tienda en línea.

---

## 2. Stack y decisiones técnicas

| Tema | Decisión |
|---|---|
| Framework | **Angular** (última versión estable), standalone components, signals donde aplique |
| Renderizado | **SSR con prerender estático** (salida estática, sin servidor). Cada ruta activa genera su propio `index.html` |
| Hosting | **GitHub Pages**, repo público `ocnilentes.github.io` (cuenta `ocnilentes`) |
| URL base | `https://ocnilentes.github.io/` → `base href="/"` |
| Despliegue | **GitHub Actions** (build + prerender + deploy a Pages) |
| Estilos | SCSS + variables CSS por marca |
| Tipografía | **Montserrat** (autoalojada con `@fontsource` o equivalente; evita depender de CDN) |
| Imágenes | WebP optimizadas, con `width`/`height` explícitos y `loading="lazy"` salvo la imagen principal |
| Tests | Unit tests con el runner por defecto del CLI de la versión instalada |
| Backend futuro | API Java + PostgreSQL (no se toca en el MVP) |

Nombre sugerido del proyecto Angular: `ocnilentes-web` (la salida suele quedar en `dist/ocnilentes-web/browser`; ajusta rutas del workflow si cambia).

---

## 3. Modelo de datos (config por marca)

Crear `src/app/brands/brand.model.ts`:

```ts
export type BrandStatus = 'active' | 'coming-soon' | 'hidden';

export interface BrandTheme {
  navy: string;    // texto/títulos
  deep: string;    // fondos oscuros
  royal: string;   // botones, enlaces
  cyan: string;    // acentos (NO para texto sobre fondo claro)
  aqua: string;    // resaltes sobre fondo oscuro
  bg: string;      // fondo general
}

export interface OpeningRule {
  days: Array<'Mo' | 'Tu' | 'We' | 'Th' | 'Fr' | 'Sa' | 'Su'>;
  open: string;               // 'HH:mm'
  close: string;              // 'HH:mm'
  lastAppointment?: string;   // 'HH:mm' (aplica a la cita visual)
  note?: string;
}

export interface Service {
  id: string;
  name: string;               // nombre visible (puede cambiar)
  description: string;
  order: number;
  visible: boolean;
  durationMinutes?: number | [number, number];
  audience?: Array<'niños' | 'adultos'>;
  acceptsExternalPrescription?: boolean;
  schedule?: ServiceSchedule; // franjas propias del servicio (p. ej. terapias)
  booking: ServiceBooking;    // cómo se agenda ESTE servicio (cada servicio puede tener un flujo distinto)
}

export interface ServiceSchedule {
  days?: Array<'Mo' | 'Tu' | 'We' | 'Th' | 'Fr' | 'Sa' | 'Su'>; // omitir si aún no está confirmado
  windows: Array<{ start: string; end: string }>;               // 'HH:mm'
  note?: string;
}

// 'whatsapp' => wa.me con el mensaje del servicio
// 'phone'    => enlace tel:
// 'online-flow' => RESERVADO para cuando exista el flujo en el backend (NO implementar llamadas a API)
// 'none'     => sin botón de agendar; solo se muestra la nota informativa
export type BookingChannel = 'whatsapp' | 'phone' | 'online-flow' | 'none';

export interface ServiceBooking {
  channel: BookingChannel;
  whatsappMessage?: string;   // solo si channel = 'whatsapp'
  ctaLabel?: string;          // texto del botón, si aplica
  note?: string;              // texto informativo mostrado en la tarjeta cuando no hay botón
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  published: boolean;         // false => no se renderiza ni va al JSON-LD
  needsReview?: boolean;      // true => pendiente de validación (p. ej. doctora)
}

export interface Brand {
  slug: string;               // ruta: /:slug
  status: BrandStatus;
  name: string;               // grafía exacta de la marca
  legalName?: string;         // PENDIENTE
  tagline: string;
  campaign?: string;
  city: string;
  region: string;             // 'Valle del Cauca'
  country: string;            // 'CO'
  address: { street: string; extra?: string; postalCode?: string };
  geo?: { lat: number; lng: number };      // PENDIENTE
  mapsUrl?: string;                         // PENDIENTE (enlace "Cómo llegar")
  contact: {
    phone: string;
    whatsapp: string;                       // solo dígitos con país: 57XXXXXXXXXX
    whatsappConfirmed: boolean;             // false => CTA principal usa tel:
    email: string;
  };
  social: { instagram?: string; facebook?: string; tiktok?: string };
  hours: OpeningRule[];
  closedNote?: string;                      // 'Domingos y festivos no hay servicio'
  audienceLabel?: string;                   // 'Atendemos niños y adultos'
  payment: string[];
  services: Service[];
  faq: FaqItem[];
  about?: { title: string; body: string };  // PENDIENTE
  theme: BrandTheme;
  assets: {
    logoColor: string;
    logoWhite: string;
    isotipo: string;
    mascot?: string;
    hero?: string;
    gallery: string[];                      // vacío hasta recibir fotos
  };
  seo: { title: string; description: string };
}
```

### Directorio (config global)

Crear `src/app/brands/directory.config.ts`:

```ts
export const directoryConfig = {
  title: 'Nuestras Ópticas',
  description: 'Conoce nuestras ópticas y encuentra la más cercana a ti.',
  intro: 'Cada óptica tiene su propia identidad y su propio equipo.',
  redirectIfSingleActive: false,   // true => "/" redirige a la única marca activa
  showComingSoon: false,           // true => tarjetas atenuadas "Próximamente"
};
```

### Reglas de visibilidad por estado

| Estado | Tarjeta en `/` | Página `/:slug` | Sitemap |
|---|---|---|---|
| `active` | Completa, botón "Visitar" | Sí (prerender) | Sí |
| `coming-soon` | Atenuada, solo si `showComingSoon` | No | No |
| `hidden` | No | No | No |

### Datos de Ocnilentes (archivo `src/app/brands/ocnilentes.ts`)

| Campo | Valor | Estado |
|---|---|---|
| slug | `ocnilentes` | OK |
| name | `Ocnilentes` | OK |
| tagline | `Precisión que inspira confianza` | OK |
| campaign | `Hay mucho por descubrir. ¡Míralo bien!` | OK |
| city / region / country | Cali / Valle del Cauca / CO | OK |
| address.street | `Centro Comercial Petecuy, Local 119, Torre A, Calle 15 No. 8-103` | OK (formato único: usar idéntico en web, Google y redes) |
| phone | `+57 315 219 19 38` | OK |
| whatsapp | `573152191938` | **PENDIENTE confirmar** → `whatsappConfirmed: false` |
| email | `ocnilentes@yahoo.com` | OK (a futuro, correo con dominio propio) |
| instagram | `ocnilentes_cali` | OK |
| facebook / tiktok | — | PENDIENTE |
| geo, mapsUrl, postalCode | — | PENDIENTE |
| payment | `['Contado', 'Tarjetas', 'Transferencias']` | OK (no agregar otros medios, como Nequi o Daviplata, sin confirmar) |
| audienceLabel | `Atendemos niños y adultos` | OK |
| about | — | PENDIENTE |
| legalName | — | PENDIENTE |

**Horarios**

| Días | Abre | Cierra | Última cita |
|---|---|---|---|
| Lunes a viernes | 08:00 | 18:00 | 17:40 (solo cita visual) |
| Sábado | 08:00 | 17:00 | 16:40 (solo cita visual) |
| Domingos y festivos | Cerrado | — | — |

`closedNote: 'Domingos y festivos no hay servicio'`

**Servicios** (todos desde config; los nombres pueden cambiar)

| id | name | Duración | Audiencia | Descripción |
|---|---|---|---|---|
| `cita-visual` | Cita visual | 20 min | niños y adultos (confirmar) | Evaluamos tu salud visual y te entregamos tu fórmula con atención cercana. |
| `lentes-monturas` | Lentes y monturas | — | — | Encuentra la montura que va contigo y lentes hechos a tu medida. (`acceptsExternalPrescription: true`) |
| `ortoptica` | Ortóptica (terapia visual) | 40–50 min | niños y adultos | Terapia visual con una de nuestras doctoras, para niños y adultos. (`needsReview` en el texto largo) |

**Cómo se agenda cada servicio (`booking`)**

| Servicio | `booking.channel` | Detalle |
|---|---|---|
| `cita-visual` | `whatsapp` | Mensaje: `Hola, quiero agendar una cita visual en Ocnilentes.` · Botón: "Agenda tu cita visual" |
| `lentes-monturas` | `whatsapp` | Mensaje: `Hola, quiero información sobre lentes y monturas en Ocnilentes.` |
| `ortoptica` | **`none`** (por ahora) | **No usa el chat de WhatsApp de la cita visual.** Tiene un flujo de agendamiento distinto que todavía no está automatizado ni definido en el backend. La tarjeta solo muestra horarios e información. |

**Horario de terapias (`schedule` del servicio `ortoptica`)**

| Franja | Hora |
|---|---|
| Mañana | 7:00 a.m. – 8:00 a.m. |
| Tarde | 5:00 p.m. – 6:00 p.m. |

- Los **días** en que se dan las terapias están `PENDIENTES`: omitir `schedule.days` hasta confirmarlos y **no suponer** lunes a viernes.
- La franja de la mañana queda **fuera del horario general** de atención (08:00). Por eso el horario de terapias se modela y se muestra **aparte**, no dentro de `hours`.
- Texto informativo propuesto para `booking.note` (pendiente de validación del cliente): `El agendamiento de las terapias se gestiona por un proceso aparte. Muy pronto te contamos cómo.`

**FAQ**

| id | Pregunta | Respuesta | published |
|---|---|---|---|
| `como-agendo` | ¿Cómo agendo mi cita visual? | ¡Fácil! Escríbenos por WhatsApp y te asignamos la hora. | true |
| `horario` | ¿Cuál es el horario? | Generada desde `hours` + `closedNote` (no escribir a mano) | true |
| `ubicacion` | ¿Dónde están ubicados? | Generada desde `address` | true |
| `ortoptica-que-es` | ¿Qué es la ortóptica? | Es un servicio de terapia visual: ejercicios para mejorar cómo trabajan tus ojos en equipo. Cuéntanos tu caso y te orientamos. | true, `needsReview: true` |
| `ninos` | ¿Atienden niños? | ¡Claro! En Ocnilentes atendemos niños y adultos. | true |
| `quien-terapia` | ¿Quién da la terapia? | Una de nuestras doctoras del local. | true |
| `duracion-cita` | ¿Cuánto dura la cita visual? | Unos 20 minutos. | true |
| `duracion-terapia` | ¿Cuánto dura una sesión de terapia? | Entre 40 y 50 minutos. | true |
| `horario-terapia` | ¿En qué horario son las terapias? | Generada desde `schedule` del servicio: de 7:00 a 8:00 a.m. o de 5:00 a 6:00 p.m. (no escribir a mano) | true |
| `como-agendo-terapia` | ¿Cómo agendo una terapia? | **Sin respuesta definida.** El flujo de agendamiento de terapias aún no está listo. | **false** (no renderizar ni incluir en JSON-LD hasta definirlo) |
| `formula-externa` | ¿Puedo traer mi fórmula y solo comprar los lentes? | ¡Sí! Puedes traer tu fórmula y elegir tus lentes y montura con nosotros. Si prefieres, también puedes hacerte la cita visual. | true |
| `pagos` | ¿Qué formas de pago aceptan? | Aceptamos pago de contado, con tarjetas y por transferencia. | true |

> No agregar preguntas sobre edad mínima, número de sesiones, precios ni resultados clínicos. Son afirmaciones de salud que debe validar el cliente o la doctora.

**Theme (valores estimados, ajustables sin tocar componentes)**

| Token | Valor |
|---|---|
| navy | `#07165A` |
| deep | `#142796` |
| royal | `#2D67F7` |
| cyan | `#00B1E8` |
| aqua | `#4BF5F0` |
| bg | `#F3F9FF` |

**SEO de Ocnilentes**

- `seo.title`: `Ocnilentes | Óptica en Cali – Cita visual, lentes y ortóptica`
- `seo.description` (≤160 caracteres): `Ocnilentes, tu óptica en Cali. Cita visual, lentes y monturas, y terapia visual (ortóptica) para niños y adultos. Agenda tu cita visual por WhatsApp.`

---

## 4. Estructura de carpetas objetivo

```
src/app/
  core/
    brand.service.ts        # lista/filtra marcas por status, busca por slug
    seo.service.ts          # Title, Meta, canonical, OG, JSON-LD
    theme.service.ts        # aplica theme como variables CSS
    whatsapp.util.ts        # arma enlaces wa.me / tel:
    hours.util.ts           # formatea horarios para UI y JSON-LD
  brands/
    brand.model.ts
    directory.config.ts
    ocnilentes.ts
    index.ts                # export const BRANDS: Brand[]
  shared/
    site-header/  site-footer/  whatsapp-button/  hero/
    services-section/  hours-section/  location-section/
    faq-section/  brand-card/
  features/
    directory/              # ruta "/"
    brand-page/             # ruta "/:brand"
    legal/                  # /politica-de-datos (placeholder)
    panel/                  # reservado, NO implementar (fase 7)
    not-found/
  app.routes.ts
  app.routes.server.ts      # modos de render por ruta
public/ (o src/assets/)     # según el CLI de la versión instalada
  brands/ocnilentes/        # logo-color.svg, logo-white.svg, isotipo.svg, mascot.webp, gallery/
docs/
  PENDIENTES.md
  AGREGAR-NUEVA-OPTICA.md
.github/workflows/deploy.yml
```

---

## 5. Fases de implementación

### Fase 1 — Proyecto base

**Tareas**
1. Crear el proyecto Angular con SSR y salida estática. Habilitar `strict`.
2. Configurar fuente Montserrat (pesos 400, 500, 700, 800) autoalojada.
3. Crear estilos globales: reset ligero, tipografía, variables CSS por defecto (tema neutro del directorio).
4. Añadir `README.md` con comandos, estructura y cómo agregar una óptica.

**Aceptación**
- `npm run build` termina sin errores.
- La página base se sirve y la fuente carga sin peticiones a CDN externos.

### Fase 2 — Modelo, config y servicios del núcleo

**Tareas**
1. Implementar `brand.model.ts`, `directory.config.ts`, `ocnilentes.ts` y `index.ts` con los datos de la sección 3.
2. `BrandService`:
   - `activeBrands()`, `visibleInDirectory()`, `bySlug(slug)` (solo marcas `active`).
3. `ThemeService`: aplica `theme` como variables (`--navy`, `--deep`, `--royal`, `--cyan`, `--aqua`, `--bg`) en el contenedor de la página de marca. El directorio usa tema neutro (fondo `#F3F9FF`, texto `#07165A`, sin degradado de Ocnilentes).
4. `whatsapp.util.ts`: generar `https://wa.me/<numero>?text=<mensaje codificado>`. Si `whatsappConfirmed === false`, el CTA principal usa `tel:+57...` y el texto "Llámanos para agendar".
   - El CTA de cada tarjeta de servicio se resuelve **solo** con `service.booking.channel`. Si es `none`, no se renderiza botón de agendar y se muestra `booking.note`. Nunca reutilizar el mensaje de la cita visual en servicios con otro flujo.
5. `hours.util.ts`: convertir `hours` a (a) filas de tabla legibles y (b) `openingHoursSpecification`.

**Aceptación**
- Tests unitarios: filtrado por `status`, `bySlug` devuelve `undefined` para marcas no activas, enlace de WhatsApp correctamente codificado (tildes, signos de apertura), fallback a `tel:` si no está confirmado, y un servicio con `booking.channel: 'none'` no genera ningún enlace de agendamiento.

### Fase 3 — Rutas y directorio

**Tareas**
1. Rutas:
   - `/` → `DirectoryComponent`
   - `/:brand` → `BrandPageComponent` (si el slug no es una marca activa → `not-found`)
   - `/politica-de-datos` → página placeholder
   - `/panel/**` → reservado (ver fase 7)
   - `**` → `not-found`
2. `DirectoryComponent`:
   - Título "Nuestras Ópticas", texto introductorio de `directoryConfig`.
   - Tarjetas (`brand-card`) con logo, nombre, ciudad y botón "Visitar" para marcas `active`.
   - Respetar `showComingSoon` y `redirectIfSingleActive`.
   - Estructura lista para agrupar/filtrar por ciudad (sin implementar filtro todavía).
3. Con una sola marca activa, la portada debe verse **intencional** (tarjeta única centrada con texto de contexto), no vacía.
4. `app.routes.server.ts`: prerender de `/` y de `/:brand` con `getPrerenderParams` devolviendo **solo los slugs con `status: 'active'`** leídos de la misma config. `/panel/**` en modo cliente.

**Aceptación**
- El build genera `/index.html` y `/ocnilentes/index.html` y **no** genera rutas de marcas no activas.
- Cambiar `status` de una marca a `active` en la config y recompilar genera su página sin tocar ningún otro archivo.

### Fase 4 — Página de la óptica (plantilla única)

**Secciones, en este orden**

| # | Sección | Contenido | Fuente |
|---|---|---|---|
| 1 | Header | Logo, enlaces ancla, botón CTA | config |
| 2 | Hero | H1 `{name}, tu óptica en {city}`, tagline, campaign como subtítulo, CTA "Agenda tu cita visual", mascota/imagen | config |
| 3 | Servicios | Tarjetas ordenadas por `order`, solo `visible`, con duración y etiqueta de audiencia. Cada tarjeta resuelve su botón según `booking.channel`. La de ortóptica muestra sus franjas de horario y la nota informativa, **sin botón de WhatsApp** | config |
| 4 | Sobre nosotros | Solo si `about` existe; si no, **no renderizar** | config |
| 5 | Horarios | Tabla + `closedNote` + última cita visual de cada día (lunes a viernes 5:40 p.m., sábado 4:40 p.m.), tomada de `hours[].lastAppointment`. Debajo, un bloque separado "Horario de terapias" con las franjas de `schedule` | config |
| 6 | Ubicación | Dirección, botón "Cómo llegar" (`mapsUrl`); mapa embebido solo si hay `geo`/`mapsUrl`, de lo contrario omitir | config |
| 7 | Preguntas frecuentes | Solo `published: true`; acordeón accesible | config |
| 8 | Pie | Contacto, redes, formas de pago, enlace a política de datos, año | config |
| — | Botón flotante de WhatsApp | Siempre visible en móvil; abre el chat de **cita visual**; respeta `whatsappConfirmed`. Rotularlo "Agenda tu cita visual" para no confundirlo con el flujo de terapias | config |

**Reglas de contenido**
- La "última cita" (5:40 p.m. de lunes a viernes, 4:40 p.m. los sábados) aplica **solo a la cita visual** y se lee siempre de `hours[].lastAppointment`, nunca escrita a mano. No mostrarla como regla de la terapia: las terapias tienen sus propias franjas (7:00–8:00 a.m. y 5:00–6:00 p.m.), que caben en bloques de una hora.
- **Terapias:** no ofrecer "agendar por WhatsApp" ni ningún botón de agendamiento para la ortóptica mientras `booking.channel` sea `none`. No prometer fecha de lanzamiento del flujo. No incluir las franjas de terapia en `openingHoursSpecification` del JSON-LD (la de 7:00 a.m. queda fuera del horario general y declararía un horario de apertura falso); van solo como texto del servicio.
- El H2 de servicios o la descripción debe incluir la expresión "examen visual" (término de búsqueda frecuente), manteniendo "Cita visual" como nombre del servicio.
- Si una FAQ tiene `needsReview: true`, publicarla igual pero listarla en `docs/PENDIENTES.md`.
- Sin promesas de curación ni resultados garantizados.
- Sin sección "Nuestro equipo" en el MVP (decisión pendiente y requiere autorización escrita de las doctoras).
- Galería: si `gallery` está vacío, usar placeholders con degradado de marca y la mascota OCNI; no mostrar marcos vacíos.

**Diseño**
- Mobile-first (la mayor parte del tráfico llegará de Instagram y WhatsApp).
- Tema: fondo `bg`, texto `navy`, botones `royal` con texto blanco, secciones oscuras `deep` con acentos `aqua`.
- **Contraste:** no usar `cyan` como color de texto ni como fondo con texto blanco (contraste insuficiente). `aqua` solo sobre fondos oscuros.
- Radios redondeados y tipografía Montserrat pesada en títulos, coherente con el rebranding (formas redondeadas, sensación cercana y moderna).
- Respetar `prefers-reduced-motion`; animaciones mínimas.

**Aceptación**
- Toda la información visible proviene de `ocnilentes.ts` (buscar con grep: no deben existir textos de negocio hardcodeados en componentes).
- Ocultar un servicio (`visible: false`) lo quita de la tarjeta, del JSON-LD y del directorio.
- La tarjeta de ortóptica muestra las franjas 7:00–8:00 a.m. y 5:00–6:00 p.m., no muestra botón de WhatsApp y no enlaza al chat de cita visual.
- Cambiar `booking.channel` de un servicio cambia su botón sin modificar componentes.
- Navegable por teclado, con foco visible y jerarquía de encabezados correcta (un solo `h1`).
- Sin desbordamiento horizontal a 360 px de ancho.

### Fase 5 — SEO y datos estructurados

**Tareas**
1. `SeoService` por ruta: `title`, `meta description`, `canonical` (`https://ocnilentes.github.io/ocnilentes`), Open Graph y Twitter Card (`og:locale=es_CO`).
2. JSON-LD en la página de marca (inyectado en el HTML prerenderizado, no solo en cliente):
   - `Optician` con `name`, `description`, `url`, `logo`, `telephone`, `email`, `address` (`PostalAddress`: streetAddress, addressLocality, addressRegion, addressCountry), `openingHoursSpecification` (lunes a sábado), `sameAs` (Instagram y demás redes con valor), `makesOffer`/`hasOfferCatalog` con los servicios visibles, `geo` **solo si existe**.
   - Omitir cualquier propiedad cuyo dato sea `PENDIENTE`. **No enviar campos vacíos o inventados.**
   - `FAQPage` con las FAQ `published: true`.
3. Generar en el build:
   - `sitemap.xml` con `/` y las marcas `active`.
   - `robots.txt` que permita todo salvo `/panel/`, y apunte al sitemap.
4. Directorio: título neutro (`Nuestras Ópticas`), enlaces internos claros hacia cada marca activa.
5. `/panel/**` y `/politica-de-datos` (mientras sea placeholder) con `noindex`.
6. Un solo `h1` por página; textos únicos por marca.

**Aceptación**
- Al abrir el HTML prerenderizado de `/ocnilentes/` (ver código fuente, no el DOM) aparecen `<title>`, `<meta name="description">`, canonical y el JSON-LD.
- El JSON-LD valida sin errores en el validador de datos estructurados de Schema.org / Google Rich Results Test (verificación manual).
- `sitemap.xml` solo lista rutas existentes.

### Fase 6 — Despliegue en GitHub Pages

**Tareas**
1. Crear `.github/workflows/deploy.yml`:
   - Disparador: `push` a `main`.
   - Permisos: `contents: read`, `pages: write`, `id-token: write`.
   - Pasos: `checkout` → `setup-node` (versión que exija Angular, con caché npm) → `npm ci` → `npm run build` → copiar `index.html` a `404.html` en el directorio de salida → `upload-pages-artifact` → `deploy-pages`.
   - Verificar versiones vigentes de cada *action* antes de fijarlas.
2. Agregar archivo `.nojekyll` en la salida si es necesario para que Pages sirva carpetas que empiezan con `_`.
3. Documentar en el README cómo activar Pages: *Settings → Pages → Source: GitHub Actions*.

**Aceptación**
- Un `push` a `main` publica el sitio en `https://ocnilentes.github.io/`.
- `https://ocnilentes.github.io/ocnilentes` carga directo (sin pasar por la portada) y una URL inexistente muestra la página 404 propia.

### Fase 7 — Reservar estructura del dashboard (sin implementar)

**Tareas**
1. Crear `features/panel/` con una ruta *lazy* `/panel` que muestre únicamente "Próximamente" y tenga `noindex`.
2. Documentar en el README la decisión de arquitectura futura:
   - El front será cliente y consumirá la API Java (HTTPS + CORS permitiendo el origen de GitHub Pages).
   - La seguridad real vive en la API (Spring Security, JWT, roles, filtro por sede). Un guard en Angular solo oculta pantallas.
   - Se manejarán datos de salud y de menores: tratamiento especial bajo la Ley 1581 de 2012. **Validar con un abogado antes de lanzar el dashboard.**
3. **No** implementar login, interceptores, guards ni llamadas a API en esta fase. Eso corresponde a la sección 11, en la rama `Dashboard`.
4. **Punto de extensión para el agendamiento de terapias:** el tipo `BookingChannel` ya incluye `'online-flow'`. En el MVP solo debe existir como valor reservado (sin componente, sin servicio HTTP, sin llamadas a API). Documentar en el README que, cuando el backend tenga el flujo, bastará con cambiar `booking.channel` del servicio y añadir el componente de agendamiento, sin tocar el resto de la plantilla. Ese flujo manejará datos de salud y de menores: aplica la misma validación legal.

**Aceptación**
- `/panel` no aparece en el sitemap y está excluido en `robots.txt`.

### Fase 8 — QA y entrega

**Checklist**
- [ ] Build y tests pasan en local y en CI.
- [ ] Lighthouse móvil: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95, Best Practices ≥ 90 (meta orientativa).
- [ ] Probado en 360 px, 768 px y 1280 px.
- [ ] Enlaces de WhatsApp/teléfono/correo/Instagram funcionan.
- [ ] Ninguna imagen sin `alt`; imágenes decorativas con `alt=""`.
- [ ] Sin peticiones a dominios de terceros salvo los necesarios (mapa, si se usa).
- [ ] `docs/PENDIENTES.md` actualizado.
- [ ] `docs/AGREGAR-NUEVA-OPTICA.md` escrito.
- [ ] README completo.

---

## 6. Páginas legales

- `/politica-de-datos`: página placeholder con el aviso "Texto pendiente de validación legal".
- **No redactar una política de tratamiento de datos real.** Debe provenir del cliente o de un abogado. Enlazar desde el pie de página.
- El MVP no recolecta datos personales (no hay formularios) ni usa cookies de terceros. Si se agrega analítica, requiere consentimiento y revisión.

---

## 7. Cómo agregar una nueva óptica (documentar en `docs/AGREGAR-NUEVA-OPTICA.md`)

1. Crear `src/app/brands/<slug>.ts` con la interfaz `Brand`.
2. Subir logos y fotos a `public/brands/<slug>/` (WebP optimizado, SVG para logos).
3. Registrar la marca en `brands/index.ts`.
4. Cambiar `status` a `active` (o `coming-soon` si se quiere mostrar atenuada).
5. Compilar y verificar que se generó `/<slug>/index.html` y que aparece en `sitemap.xml`.
6. Crear el Google Business Profile de esa sede con datos idénticos (nombre, dirección, teléfono).

---

## 8. Tareas manuales (no son de código; las hace el equipo humano)

| Tarea | Responsable |
|---|---|
| Activar verificación en dos pasos (2FA) en la cuenta `ocnilentes` | Tú |
| Asociar un correo del negocio a la cuenta de GitHub | Tú / cliente |
| Crear y verificar el **Google Business Profile** de Ocnilentes, con la web apuntando a `https://ocnilentes.github.io/ocnilentes` | Cliente + tú |
| Registrar el sitio en Google Search Console y enviar el `sitemap.xml` | Tú |
| Poner el enlace de la web en Instagram y en el perfil de Google | Cliente |
| Entregar 5 a 8 fotos propias del local, equipo y productos | Cliente |
| Entregar logo e isotipo en SVG (versión a color y blanca) y códigos de color oficiales | Cliente |
| Confirmar si el 315 219 19 38 es WhatsApp | Cliente |
| Validar el texto de ortóptica y las FAQ marcadas con revisión | Doctora |
| Definir cómo se agendan hoy las terapias (canal, número o proceso) y qué texto mostrar mientras no esté el flujo automatizado | Cliente |
| Política de tratamiento de datos | Cliente / abogado |

---

## 9. Pendientes abiertos (copiar a `docs/PENDIENTES.md`)

| # | Pendiente | Impacto en el código |
|---|---|---|
| 1 | ¿El 315 219 19 38 es WhatsApp? | `contact.whatsappConfirmed` |
| 2 | Días en que se dan las terapias (franjas ya definidas: 7:00–8:00 a.m. y 5:00–6:00 p.m.) | `services.ortoptica.schedule.days` |
| 3 | Validación de textos de ortóptica por la doctora | `needsReview` en servicio y FAQ |
| 4 | ¿Se aceptan otros medios de pago específicos (Nequi, Daviplata)? Las transferencias ya están confirmadas | `payment`, FAQ `pagos` |
| 5 | Fotos del local | `assets.gallery`, `assets.hero` |
| 6 | Logo e isotipo en SVG y colores oficiales | `assets`, `theme` |
| 7 | Rebranding: ¿está aprobado? (hoy se asume la identidad nueva) | `assets`, `theme` |
| 8 | Sección "Nuestro equipo" (requiere autorización escrita) | nueva sección opcional |
| 9 | Coordenadas, enlace de Google Maps y código postal | `geo`, `mapsUrl`, `address.postalCode` |
| 10 | Texto "Sobre nosotros" y años de trayectoria | `about` |
| 11 | Facebook, TikTok u otras redes | `social` |
| 12 | Nombre del grupo (título del directorio) | `directoryConfig.title` |
| 13 | ¿Mostrar las otras 3 como "Próximamente" u ocultas? | `directoryConfig.showComingSoon` |
| 14 | Nombres exactos de las otras 3 ópticas | nuevas configs |
| 15 | Política de datos real | `/politica-de-datos` |
| 16 | Canal actual para agendar terapias y texto a mostrar mientras no haya flujo automatizado | `services.ortoptica.booking` (`channel`, `note`, `ctaLabel`), FAQ `como-agendo-terapia` |
| 17 | Flujo de agendamiento de terapias en el backend (Java/PostgreSQL) | `booking.channel: 'online-flow'` + componente futuro (fase posterior al MVP) |

---

## 10. Definición de "terminado" del MVP

- Sitio publicado en `https://ocnilentes.github.io/` con directorio en `/` y página de Ocnilentes en `/ocnilentes`.
- Toda la información visible sale de la config; ningún dato de negocio hardcodeado.
- Agregar o activar una óptica no exige cambiar componentes.
- HTML prerenderizado con metadatos y JSON-LD correctos.
- Sin datos inventados: los pendientes están omitidos o señalados.
- Estructura del dashboard reservada, sin lógica de autenticación.
- Documentación (`README`, `PENDIENTES`, `AGREGAR-NUEVA-OPTICA`) al día.

---

## 11. Dashboard del personal (rama `Dashboard`)

Esta sección no forma parte del MVP público. El trabajo descrito aquí se hace en la rama `Dashboard`.

> Actualizada el 2026-12-01 para reflejar el código vigente del panel (decisión confirmada).
> Donde esta sección y el código difieran, manda el código; corrige esta sección.
> Rediseño visual en curso: `docs/PLAN-REDISENO-DASHBOARD.md`. Marca: `docs/marca/MARCA.md`.

No implementar en esta fase el backend, Spring Security ni el envío de WhatsApp. El entregable de
código son las pantallas Angular y un cliente HTTP que cumpla el contrato. La autorización real
queda en Agendify. Sin servidor, el panel funciona en modo de ejemplo (cuentas y datos `demo-*`)
y lo avisa en pantalla.

### 11.1 Decisiones cerradas

- Roles: `ADMIN`, `DOCTOR`, `RECEPCION` y `GESTOR_ORDENES` (nombre provisional).
- Tras el login, `/panel` redirige al primer módulo del rol. Más adelante se pueden sumar módulos.
- Módulos: `ADMIN` ve Citas y Órdenes. `DOCTOR` y `RECEPCION` ven solo Citas. `GESTOR_ORDENES` ve solo Órdenes.
- Una doctora equivale a un consultorio. El usuario `DOCTOR` tiene `consultorio: A | B` y no puede cambiarlo.
- **Citas editables** para `ADMIN` y `RECEPCION`: grilla por horas igual a la hoja de Excel
  (franjas del consultorio, almuerzo no agendable, domingo cerrado). Se crea, edita y borra por fila.
  `DOCTOR` solo consulta.
- Campos de la cita: hora, nombre, cédula, teléfono, observación, asistencia y origen (`BOT`, `SHEET`, `MANUAL`).
- Asistencia: `CONFIRMO`, `LLEGO`, `ASISTIO`, `NO_ASISTIO`, `CANCELO`.
- La vista de Citas muestra un día, con botón «Hoy» y selector de fecha. Sin calendario mensual.
- **Órdenes**: hoja diaria. El gestor escribe filas borrador al llegar las órdenes al local
  (el **número de orden se escribe**, viene del laboratorio). El borrador **no pide estado**.
- «Finalizar» confirma con un modal y registra todas las filas del día como `LISTA` (llegada al local).
  Ese registro es el gancho del aviso por WhatsApp, que no se envía en esta fase.
- Estados persistidos, solo dos: `LISTA` y `ENTREGADA`. No existe `EN_LABORATORIO`. Si la orden no
  está guardada, para el personal y para el paciente significa lo mismo: sigue en el laboratorio o no existe.
- El paso a `ENTREGADA` se **confirma con un modal** y **no se revierte desde la interfaz**
  (corta el recordatorio). Una corrección futura, solo `ADMIN`.
- `UTILIDAD` la calcula el servidor (`precio - costo`); la hoja la muestra como vista previa.
  `FECHA DE LLEGADA` es la fecha de registro y no se edita.
- La consulta pública devuelve solo el estado, sin nombre, teléfono, precios ni cédula.
- Habrá datos de salud y de menores. Validar el tratamiento con un abogado, bajo la Ley 1581 de 2012,
  antes de publicar el dashboard. La página pública no muestra datos del paciente.
- No inventar sedes, laboratorios, precios ni nombres de doctoras. El laboratorio es texto libre y
  queda marcado `TODO(pending)` mientras no exista catálogo.

### 11.2 Qué ya existe y qué agrega este contrato

Agendify (`com.ocnilentes.mediagenda`) ya guarda citas en `appointments` (fecha, hora, consultorio
`A`/`B`, nombre, cédula, teléfono, asistencia, estado `SCHEDULED`/`CANCELLED`). El bot asigna el
consultorio.

Este contrato agrega: usuarios y roles con JWT, lectura **y edición** de citas desde el panel
(con `observacion` y `LLEGO`), y el módulo de órdenes. Las órdenes no se modelan como citas.

### 11.3 Rutas Angular

Todas de cliente. `/panel` y `/estado-orden` llevan `noindex`. `estado-orden` se declara antes de `:brand`.

| Ruta | Quién entra | Qué ve |
|---|---|---|
| `/panel/login` | Público (si hay sesión, va a `/panel`) | Acceso del personal |
| `/panel` | Roles autenticados | Redirige al primer módulo del rol |
| `/panel/citas` | `ADMIN`, `RECEPCION` (editan), `DOCTOR` (consulta) | Grilla del día por consultorio |
| `/panel/ordenes` | `ADMIN`, `GESTOR_ORDENES` | Hoja del día, búsqueda, días anteriores, paso a entregada |
| `/estado-orden` | Paciente, sin login | Estado, o la frase genérica |

Un guard de Angular solo oculta pantallas. Quien entre a una ruta de otro rol vuelve a `/panel`.
Un solo `h1` por pantalla. Sin `cyan` ni `aqua` como color de texto sobre fondo claro. Panel utilitario
y sobrio, en español (Colombia).

### 11.4 Pantallas

**Citas.** Grilla del día con hora, nombre, cédula, teléfono, observación y asistencia, coloreada
según la asistencia. `ADMIN` y `RECEPCION` eligen consultorio, editan y guardan por fila. `DOCTOR`
ve solo su consultorio, sin edición. Error de red: mensaje y «Reintentar», sin datos inventados.

**Órdenes.** Hoja del día con filas borrador (orden, laboratorio, fecha de venta, paciente,
teléfono, tipo de lente, costo, precio, casilla) y utilidad calculada en vivo. «Finalizar» abre la
confirmación y luego el aviso de éxito. En el listado, el estado pasa de `LISTA` a `ENTREGADA` con
confirmación y queda bloqueado. Búsqueda por paciente o número de orden. Días anteriores por fecha.
Sin coincidencias: «Sigue en el laboratorio o no existe».

**Consulta pública.** Un campo para el número de orden. `LISTA`: «Lista para recoger».
`ENTREGADA`: «Entregada». Ausente: «Sigue en el laboratorio o no existe».

### 11.5 Contrato de API

> **Vigente (2026-12-02):** Agendify implementó el contrato en inglés (`Agendify/docs/PANEL-API-CONTRACT.md`):
> `username/password`, roles `RECEPTIONIST`/`ORDER_MANAGER`, `READY`/`DELIVERED`, `POST /panel/orders/arrivals`,
> órdenes pedidas por rango de fechas (`from` obligatorio) y errores con `code`. El front traduce en
> `src/app/panel/panel-wire.ts`, y los nombres en español de abajo siguen siendo los del front.

Precios y costos como enteros en pesos colombianos. Teléfono normalizado. Errores 401, 403 y
validación (422) en español.

- **POST `/api/v1/auth/login`** · público · `{ usuario, contrasena }` → `{ token, usuario: { id, nombre, rol, consultorio? } }`. `consultorio` obligatorio si el rol es `DOCTOR`. Errores 401 y 422.
- **GET `/api/v1/auth/me`** · autenticado · el mismo usuario. 401.
- **GET `/api/v1/panel/appointments?from&to&consultorio`** · `ADMIN`, `RECEPCION`, `DOCTOR` · solo `SCHEDULED`. El servidor fuerza el consultorio del `DOCTOR`. Response: id, fecha, hora, consultorio, nombre, cédula, teléfono, observación, asistencia, origen. `GESTOR_ORDENES` recibe 403.
- **POST `/api/v1/panel/appointments`** · `ADMIN`, `RECEPCION` · crea en una franja libre (`fecha`, `hora`, `consultorio`, datos del paciente, asistencia). 409 si la franja está ocupada.
- **PATCH `/api/v1/panel/appointments/{id}`** · `ADMIN`, `RECEPCION` · nombre, cédula, teléfono, observación, asistencia.
- **DELETE `/api/v1/panel/appointments/{id}`** · `ADMIN`, `RECEPCION`.
- **POST `/api/v1/panel/orders/llegada`** · `ADMIN`, `GESTOR_ORDENES` · `{ ordenes: [...] }` sin estado → todas quedan `LISTA` con llegada de hoy. Response `{ recibidas }`.
- **POST `/api/v1/panel/orders`** · mismos roles · alta individual, sin estado.
- **GET `/api/v1/panel/orders?q&estado`** · mismos roles · `q` busca por número, nombre o teléfono.
- **PATCH `/api/v1/panel/orders/{id}`** · mismos roles · solo `casilla` y el paso `LISTA → ENTREGADA`. El servidor rechaza `ENTREGADA → LISTA` (422).
- **GET `/api/v1/public/orders/{numeroOrden}`** · sin login · `{ estado, mensaje }`. El número ausente usa la frase genérica y el mismo cuerpo, sin un 404 que entregue otro dato.

### 11.6 Fuera de esta fase

Spring Security y su implementación, plantillas y envío de WhatsApp, calendario mensual,
login de pacientes, reversión de `ENTREGADA` y el estado `EN_LABORATORIO`.

### 11.7 Aceptación

- Cada rol, al iniciar sesión, llega a su primer módulo y solo ve sus módulos.
- `DOCTOR` ve las citas de su consultorio sin poder editarlas; `ADMIN` y `RECEPCION` las editan.
- La hoja de órdenes no ofrece estado y «Finalizar» las deja en `LISTA`.
- Pasar a `ENTREGADA` pide confirmación y no se puede deshacer desde la interfaz.
- Una orden ausente, en el panel y en `/estado-orden`, muestra la misma idea: sigue en el laboratorio o no existe.
- `/estado-orden` no muestra datos personales y no queda capturada por `:brand`.
- `/panel` no entra al sitemap.

---

## Anexo A — Regla persistente sugerida para Cursor

Guardar como `.cursor/rules/project.mdc`:

```md
---
description: Reglas del proyecto Ocnilentes Web
alwaysApply: true
---
- Angular standalone, TypeScript strict, SCSS con variables CSS.
- Todo dato de negocio (nombre, horarios, servicios, FAQ, contacto) vive en src/app/brands/. Nunca hardcodear en componentes.
- No inventar datos. Lo desconocido va como TODO(pending) y en docs/PENDIENTES.md.
- No usar imágenes de terceros. Usar placeholders hasta recibir fotos del cliente.
- Textos en español (Colombia). Un solo h1 por página.
- No usar cyan como color de texto sobre fondo claro (contraste).
- Cada marca activa se prerenderiza; las no activas no generan ruta ni sitemap.
- No implementar login/dashboard en el MVP; solo reservar /panel con noindex.
- Cada servicio define su propio `booking.channel`. La terapia (ortóptica) NO usa el WhatsApp de cita visual y no tiene botón de agendar hasta que exista su flujo; 'online-flow' es solo un valor reservado.
- Sin secretos en el repo (es público).
- Verificar en la documentación oficial de Angular la configuración de SSR/prerender de la versión instalada.
```

## Anexo B — Plan de rediseño visual

> **Instrucciones para Cursor**
> 1. Agrega este anexo al final de `PLAN-ocnilentes-web.md` (después del Anexo A).
> 2. **En todo lo visual, este anexo prevalece** sobre el bloque "Diseño" de la Fase 4 y sobre cualquier decisión de estilo anterior.
> 3. **No cambies** el modelo de datos, el contenido, el SEO, el JSON-LD, las rutas ni el prerender. Este anexo toca presentación y corrige errores de comportamiento de los botones.
> 4. El anexo es independiente del framework (Angular o Astro). Aplícalo con el que esté instalado en el proyecto.
> 5. Ejecuta las fases R1 a R6 en orden, una rama por fase, y verifica los criterios de aceptación antes de unirlas a `main`.

---

## B.1 Diagnóstico del estado actual (revisado sobre capturas en móvil)

**Por qué se ve plano**

1. Todo el contenido está en la misma tarjeta blanca redondeada, con el mismo radio y la misma sombra, sobre un fondo celeste claro. Ninguna sección pesa más que otra.
2. No hay secciones oscuras ni ritmo. El rebranding alterna bloques azul profundo con bloques claros; la web solo usa el azul en el pie.
3. No llegaron los rasgos propios de la marca: títulos muy pesados y apretados, texto en contorno, formas curvas con degradado en las esquinas y el efecto de desenfoque de "¡Míralo bien!".
4. El hero es texto dentro de una caja y la mascota OCNI va aparte, como imagen pegada.
5. Componentes sin diseñar: viñetas del navegador, enlaces subrayados por defecto, tabla de cuatro columnas apretada en móvil.

**Errores concretos a corregir**

| # | Error | Dónde se ve |
|---|---|---|
| E1 | El botón "Llámanos para agendar" aparece tres veces a la vez (encabezado, hero y botón flotante) | Home, móvil |
| E2 | El botón flotante tapa contenido (título "Servicios", franjas de terapia, nota de domingos y festivos) | Home, móvil |
| E3 | Los títulos de sección están pegados al borde izquierdo, desalineados con las tarjetas | Servicios, Horarios |
| E4 | Las franjas de terapia son una lista anidada y sangrada dentro de otra viñeta | Tarjeta de ortóptica |
| E5 | El logo del pie va dentro de una caja blanca porque no se usó la versión en blanco | Pie |
| E6 | Textos de botón inconsistentes: unos dicen "Llámanos para agendar" y otros "Agenda tu cita visual" o "Escríbenos…". La regla de respaldo a llamada (`whatsappConfirmed: false`) se aplicó solo a algunos botones | Hero vs. servicios |
| E7 | La imagen de OCNI parece tomada de la diapositiva del PDF, con su globo de texto incluido (texto dentro de una imagen) | Hero |
| E8 | Listas con viñetas por defecto en servicios y en el pie | Servicios, pie |
| E9 | Separador con punto medio y año suelto en el pie ("Política de datos · 2026") | Pie |

---

## B.2 Correcciones obligatorias (Fase R1)

**E1 y E2 — Estrategia de botones (una sola llamada a la acción visible a la vez)**

| Pantalla | Encabezado | Hero | Botón flotante |
|---|---|---|---|
| Móvil | Solo logo, **sin botón** | Botón principal | Aparece **solo cuando el hero sale de la vista** (IntersectionObserver) y se oculta cuando el pie entra en la vista |
| Escritorio (≥ 1024 px) | Logo, enlaces ancla y botón | Botón principal | **No existe** |

- El contenedor principal de la página lleva `padding-bottom` suficiente (altura del botón flotante + `env(safe-area-inset-bottom)`) para que nunca tape contenido.
- El botón flotante es corto, con una sola línea de texto, sin cubrir más de la mitad del ancho en móvil.

**E6 — Regla única de CTA por servicio**

- Toda la lógica vive en una sola función (`resolveBookingCta(service, brand)`), usada por encabezado, hero, tarjetas y botón flotante.
- Si `booking.channel === 'whatsapp'` y `contact.whatsappConfirmed === false`, el botón pasa a `tel:` y usa el texto de respaldo. **Aplica a todos los botones de canal `whatsapp`, no solo al principal.**
- Si `booking.channel === 'none'`, no se renderiza botón (se muestra `booking.note`).
- Textos propuestos (sentence case, verbo claro, sin flechas):

| Servicio | Texto normal | Texto de respaldo (sin WhatsApp confirmado) |
|---|---|---|
| Hero / flotante / cita visual | Agenda tu cita visual | Llámanos para agendar tu cita visual |
| Lentes y monturas | Consulta por lentes y monturas | Llámanos para consultar |
| Ortóptica | *(sin botón)* | *(sin botón)* |

- Ajuste al modelo (opcional, sin romper lo existente): agregar `booking.ctaLabelCall?: string`.

**Resto de correcciones**

| Error | Solución |
|---|---|
| E3 | Un solo contenedor con ancho máximo y padding lateral común. Títulos, tarjetas, tablas y texto comparten el mismo margen izquierdo |
| E4 | Las franjas de terapia son una lista propia (`<ul>`) con dos etiquetas de hora, fuera de la lista de atributos de la tarjeta |
| E5 | Usar `logo-white.svg`. Si aún no existe, renderizar el isotipo SVG con el nombre como **texto real** en blanco y dejar `TODO(pending)`. Prohibido poner el logo en una caja blanca |
| E7 | Quitar la imagen con el globo incluido. El globo "Hola, soy Ocni" se construye en HTML/CSS como texto real. La mascota se usa como imagen aparte (PNG/WebP con fondo transparente) |
| E8 | Reset de listas. Atributos (duración, audiencia) como texto simple o etiquetas, no viñetas |
| E9 | Dos elementos independientes: `© {año} {nombre de la marca}` y el enlace "Política de datos". Sin puntos medios |

**Aceptación R1**
- En móvil, nunca hay más de un botón de agendar visible.
- Ningún texto queda tapado por el botón flotante en ninguna sección.
- Con `whatsappConfirmed: false`, todos los botones de canal `whatsapp` se convierten en llamada con su texto de respaldo.
- Prueba unitaria de `resolveBookingCta` para los tres canales (`whatsapp` confirmado, `whatsapp` sin confirmar, `none`).
- Ninguna lista muestra viñetas por defecto.

---

## B.3 Concepto de diseño: "el enfoque"

La campaña de Ocnilentes es "Hay mucho por descubrir. ¡Míralo bien!", con texto desenfocado, y el negocio es la visión. La idea memorable es que **la página abre desenfocada y se enfoca**. Es el único movimiento de toda la página.

**Principio rector:** gastar la audacia en un solo lugar (el hero) y mantener el resto quieto, ordenado y legible.

**Por qué esta dirección (revisión contra lo genérico)**
- Un hero oscuro con degradado y tarjetas es el patrón por defecto de muchas plantillas. Aquí el degradado y las formas **no son decoración libre**: son los del isotipo y de las formas curvas de la marca, y se limitan a esquinas del hero y a detalles. El recurso central (el enfoque) sale de la campaña real del cliente.
- Los títulos de dos líneas en dos tonos son un patrón del propio PDF de marca ("Una identidad / que evoluciona."), no un truco genérico. Se usan solo en el hero.
- Se descartó dar a cada tarjeta la misma sombra y el mismo radio: la jerarquía se logra con bloques de color, tamaño y espacio, no con sombras.

---

## B.4 Sistema de diseño (tokens)

### Color

> **Actualizado (2026-12-01)**: la paleta coincide con el rebranding, pero los valores exactos (extraídos del PDF de marca) están en `docs/marca/MARCA.md` y mandan sobre los estimados de esta tabla. Las reglas de uso y contraste siguen vigentes.

| Token | Valor | Uso |
|---|---|---|
| `--navy` | `#07165A` | Texto principal sobre fondo claro; fondo del tramo final del hero |
| `--deep` | `#142796` | Fondos de bloques oscuros (hero, horarios, pie) |
| `--royal` | `#2D67F7` | Botones y enlaces sobre fondo claro (texto blanco encima: contraste ≈ 4,8:1) |
| `--cyan` | `#00B1E8` | Detalles gráficos. **Nunca** texto sobre fondo claro ni fondo de botón con texto blanco |
| `--aqua` | `#4BF5F0` | Texto de contorno, resaltes y foco sobre fondos oscuros |
| `--bg` | `#F3F9FF` | Fondo de bloques claros |
| `--white` | `#FFFFFF` | Texto sobre fondos oscuros |

Degradados permitidos (solo para formas de marca, no para lavados decorativos):
- Hero: `linear-gradient(160deg, var(--deep) 0%, var(--navy) 100%)`
- Formas de marca: `linear-gradient(135deg, var(--royal), var(--aqua))`

Verificar contraste con una herramienta antes de cerrar (los valores son estimados, ver pendientes del plan principal).

### Tipografía (Montserrat, autoalojada)

| Rol | Peso | Tamaño (móvil → escritorio) | Interlineado / tracking |
|---|---|---|---|
| Frase de campaña (hero) | 900 | `clamp(3rem, 15vw, 8rem)` | 0,95 / -0,02em |
| `h1` (Ocnilentes, tu óptica en Cali) | 800 | `clamp(1.5rem, 5vw, 2.25rem)` | 1,15 |
| Títulos de sección (`h2`) | 800 | `clamp(2rem, 8vw, 3.5rem)` | 1,05 / -0,01em |
| Subtítulos de tarjeta (`h3`) | 700 | `1.25rem` → `1.5rem` | 1,2 |
| Cuerpo | 400–500 | `1rem` (16 px mínimo) | 1,6 |
| Etiquetas e info secundaria | 600 | `0.875rem` | 1,4 |

- Ancho máximo de línea de texto corrido: **60–70 caracteres** (`max-width: 62ch`).
- Alineación: **a la izquierda** en todo el sitio. Centrado solo en el botón flotante y en elementos puramente gráficos.
- Títulos en *sentence case*. Sin mayúsculas sostenidas en etiquetas.

### Espacio, forma y elevación

- Escala de espacio: 4 / 8 / 16 / 24 / 40 / 64 / 96 px. Entre secciones: 64 px en móvil, 96 px en escritorio.
- **Radios diferenciados:** botones en píldora (`999px`); bloque destacado `28px`; elementos secundarios `16px`; chips `999px`. No usar un solo radio para todo.
- **Sin sombras de tarjeta.** La jerarquía se logra con bloques de color, bordes de 1 px (`rgba(7,22,90,.12)`) donde separen elementos y espacio. Única elevación permitida: el botón flotante.

---

## B.5 Layout por sección

### Encabezado

```
Móvil                         Escritorio
┌──────────────────────┐      ┌───────────────────────────────────────────┐
│ [logo]               │      │ [logo]  Servicios Horarios Preguntas [CTA]│
└──────────────────────┘      └───────────────────────────────────────────┘
```
- Móvil: solo logo, no fijo (ahorra espacio). Escritorio: puede ser fijo, con el botón principal.

### Hero (bloque oscuro, casi pantalla completa)

```
┌────────────────────────────────┐   fondo: degradado deep → navy
│ [logo blanco]                  │
│        ◜ forma curva (esquina) │
│ Ocnilentes, tu óptica en Cali  │   h1 nítido, blanco, 800
│                                │
│ Hay mucho por                  │   blanco, 800
│ Descubrir                      │   texto de contorno aqua (stroke)
│ ¡Míralo                        │   900, gigante, blanco
│ bien!                          │   ← carga desenfocado y se enfoca
│                                │
│ [Agenda tu cita visual]        │   botón royal, texto blanco
│ Atendemos niños y adultos      │
│                  ┌─────────┐   │
│  (globo HTML)    │  OCNI   │   │   mascota grande, asoma por el
│ "Hola, soy Ocni" │ (PNG)   │   │   borde inferior del hero
└──────────────────┴─────────┴───┘
        ◝ forma curva (esquina inferior derecha, degradado)
```

**Efecto de enfoque (único movimiento de la página)**

- Se aplica **a la frase "¡Míralo bien!"**, no al `h1`. El `h1` siempre es nítido (SEO y accesibilidad).
- Estado por defecto del elemento: **nítido**. La animación solo define el punto de partida, así que sin CSS/JS el texto se ve bien.

```css
.focus-in {
  animation: focus-in 1.2s cubic-bezier(.2,.7,.2,1) .15s backwards;
}
@keyframes focus-in {
  from { filter: blur(14px); opacity: .55; }
  to   { filter: blur(0);    opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .focus-in { animation: none; }
}
```

- Texto de contorno:

```css
.outline-text {
  color: transparent;
  -webkit-text-stroke: 2px var(--aqua);
}
@supports not (-webkit-text-stroke: 1px #000) {
  .outline-text { color: var(--aqua); }
}
```

- **Globo de texto:** elemento HTML con texto real ("Hola, soy Ocni"), fondo `--royal`, radio generoso y cola hacia la mascota.
- **Formas curvas de marca:** SVG decorativo con `aria-hidden="true"` en dos esquinas (arriba a la izquierda en azul `--royal`; abajo a la derecha con degradado hacia aqua), como en el PDF. Si el SVG aún no existe, construirlas con CSS (cuartos de círculo con `border-radius` y el degradado de formas de marca) y dejar `TODO(pending)`.
- **Mascota:** imagen WebP/PNG con fondo transparente, `alt="OCNI, la mascota de Ocnilentes"`, ancho aproximado 55 vw en móvil, solapando el borde inferior del hero.
- La animación corre **una sola vez** al cargar, sin repetirse al volver a la sección.

### Servicios (bloque claro, `--bg`)

```
Servicios                                 h2 alineado con el contenido
┌────────────────────────────────────┐
│ Cita visual                        │   pieza principal: fondo --navy,
│ Evaluamos tu salud visual con un   │   texto blanco, radio 28px
│ examen visual ...                  │
│ [20 min] [Niños y adultos]         │   etiquetas (chips)
│ [Agenda tu cita visual]            │
└────────────────────────────────────┘
┌────────────────────────────────────┐
│ Lentes y monturas                  │   secundaria: fondo transparente,
│ Encuentra la montura ...           │   borde de 1 px, radio 16px
│ [Consulta por lentes y monturas]   │
└────────────────────────────────────┘
┌────────────────────────────────────┐
│ Ortóptica (terapia visual)         │   acento aqua: borde izquierdo
│ Terapia visual con una de          │   grueso en --cyan, fondo --white
│ nuestras doctoras ...              │
│ [40–50 min] [Niños y adultos]      │
│ [7:00–8:00 a. m.] [5:00–6:00 p. m.]│   dos etiquetas de hora
│ El agendamiento de las terapias... │   nota informativa, sin botón
└────────────────────────────────────┘
```
- Las tres piezas **no** son idénticas: distinto fondo, jerarquía y radio, porque no tienen la misma importancia.
- Todo el contenido proviene de la config (no cambiar textos).
- Escritorio: la pieza de cita visual ocupa más ancho; las otras dos van lado a lado debajo.

### Horarios (bloque oscuro, `--deep`, para dar ritmo)

```
Horarios                                  h2 en blanco
┌────────────────────────────────────┐
│ Lunes a viernes                    │
│ 8:00 a. m. – 6:00 p. m.            │
│ Última cita visual 5:40 p. m.      │
├────────────────────────────────────┤   separadores finos: separan filas
│ Sábados                            │   de información distinta
│ 8:00 a. m. – 5:00 p. m.            │
│ Última cita visual 4:40 p. m.      │
├────────────────────────────────────┤
│ Domingos y festivos                │
│ Sin servicio                       │
├────────────────────────────────────┤
│ Terapias (ortóptica)               │
│ 7:00–8:00 a. m. y 5:00–6:00 p. m.  │
└────────────────────────────────────┘
```
- Sustituye la tabla de cuatro columnas por filas apiladas en móvil. Mantener marcado semántico accesible (`<table>` o lista de definición) y que el lector de pantalla pueda asociar día con horario.
- Los datos salen de `hours`, `closedNote` y `schedule` (nada escrito a mano).
- El horario de terapias se muestra como fila aparte, nunca mezclado con el horario general.

### Preguntas frecuentes (bloque claro)

```
Preguntas frecuentes            [OCNI pose de pregunta]
▸ ¿Cómo agendo mi cita visual?
──────────────────────────────
▸ ¿Cuál es el horario?
──────────────────────────────
...
```
- OCNI en su pose de pregunta junto al título (es el "lado cercano" de la marca según el PDF).
- Acordeón nativo con `<details>`/`<summary>` (accesible y sin JavaScript), con área táctil de al menos 48 px.
- Sin tarjetas: filas separadas por línea fina de 1 px.
- Las FAQ siguen saliendo de la config y respetando `published`.

### Pie de página (bloque oscuro, `--deep`)

```
[logo blanco]                    sin caja blanca
Teléfono  +57 315 219 19 38      lista sin viñetas, iconos SVG pequeños
Correo    ocnilentes@yahoo.com
Instagram @ocnilentes_cali
Formas de pago: contado, tarjetas y transferencias
© 2026 Ocnilentes        Política de datos
```
- Enlaces sin subrayado por defecto, con subrayado al enfocar/pasar el cursor y foco visible.
- Todo desde la config.

### Ubicación (según el plan principal)

- Dirección, botón "Cómo llegar" cuando exista `mapsUrl`. Sin mapa embebido si no hay datos. Mantener el estilo de bloque claro.

---

## B.6 Movimiento

| Permitido | Prohibido |
|---|---|
| Efecto de enfoque del hero, una sola vez | Animaciones de entrada (fade/slide) en cada sección |
| Apertura y cierre de las preguntas frecuentes | Elevación o "salto" al pasar el cursor sobre cada tarjeta |
| Retroalimentación al pulsar un botón (`:active`, escala 0,98) | Parallax, partículas, carruseles automáticos |
| Aparición/desaparición del botón flotante con transición breve (≤ 200 ms) | Cualquier otro movimiento que no responda a una acción |

Con `prefers-reduced-motion: reduce`, todo movimiento no esencial se desactiva (incluido el enfoque).

---

## B.7 Accesibilidad y calidad mínima

- Contraste de texto ≥ 4,5:1 (3:1 en texto grande). `--cyan` nunca como color de texto sobre fondo claro; `--aqua` solo sobre fondos oscuros.
- Foco visible en todo: contorno de 3 px (`--aqua` sobre oscuro, `--royal` sobre claro) con desplazamiento de 3 px.
- Áreas táctiles ≥ 44 × 44 px.
- Un solo `h1`. Jerarquía de títulos sin saltos.
- Imágenes con `alt` significativo; formas decorativas con `aria-hidden="true"` y `alt=""`.
- Sin desbordamiento horizontal a 360 px.
- Botón flotante respeta `env(safe-area-inset-bottom)`.
- El efecto de texto de contorno no debe ser el único portador del mensaje: el texto sigue siendo texto real, legible por lectores de pantalla.

---

## B.8 Assets requeridos

| Asset | Formato | Para qué | Si aún no llega |
|---|---|---|---|
| OCNI, pose de saludo | PNG/WebP con fondo transparente (ideal SVG) | Hero | Placeholder con silueta de marca y `TODO(pending)` |
| OCNI, pose de pregunta | Igual | Preguntas frecuentes | Omitir imagen, dejar solo el título |
| OCNI, pulgar arriba | Igual | Opcional (cierre/pie) | Omitir |
| Isotipo | SVG | Pie, favicon, formas | Texto real "Ocnilentes" en blanco |
| Formas curvas de marca | SVG | Esquinas del hero | Construcción con CSS (ver B.5) |
| Logo en blanco | SVG | Hero y pie | Isotipo + texto real en blanco |
| Fotos del local | WebP optimizadas | Galería (opcional) | No renderizar marcos vacíos |

- **No extraer imágenes de la diapositiva del PDF.** Deben venir los archivos originales del diseñador.
- Mascota optimizada: ≤ 150 KB a 2× (ancho útil ≈ 640 px). Decorativas y de pie con `loading="lazy"`; la del hero con carga prioritaria.

Cambios opcionales al modelo (mantener compatibilidad con lo existente):

```ts
assets: {
  // ...existente...
  mascot?: { wave?: string; question?: string; thumbsUp?: string };
  shapes?: { topLeft?: string; bottomRight?: string };
}
booking: {
  // ...existente...
  ctaLabelCall?: string;
}
```

---

## B.9 Lista de lo que NO hacer (señales de plantilla genérica)

- Etiquetas pequeñas en mayúsculas sobre cada título.
- Numeración (01 / 02 / 03) en contenido que no es una secuencia.
- Separadores con punto medio entre datos ("A · B · C").
- Flechas "→" añadidas al texto de botones o enlaces.
- Resaltar una sola palabra de un título con otro color o cursiva.
- Tarjetas idénticas con la misma sombra suave y el mismo radio.
- Lavados de degradado como decoración sin relación con la marca.
- Círculos de color con iconos genéricos.
- Emojis en la interfaz.
- Texto dentro de imágenes (el globo de OCNI, titulares, horarios).
- Más de un efecto de movimiento al cargar.

---

## B.10 Fases de implementación del rediseño

| Fase | Alcance | Criterio de aceptación |
|---|---|---|
| **R1** | Correcciones E1 a E9 (sección B.2) | Se cumplen todos los criterios de aceptación de R1 |
| **R2** | Tokens de color, tipografía, espacio y forma (B.4); contenedor común y márgenes | Las variables viven en un único archivo; ningún color ni tamaño de fuente queda escrito a mano en componentes |
| **R3** | Hero: bloque oscuro, formas, mascota, globo HTML, efecto de enfoque, texto de contorno | El efecto se ve en carga inicial, se desactiva con `prefers-reduced-motion`, el `h1` permanece nítido y el hero se ve bien con JavaScript desactivado |
| **R4** | Servicios y horarios según B.5 | Las tres piezas de servicio son visualmente distintas; horarios sin tabla apretada en 360 px |
| **R5** | Preguntas frecuentes (acordeón nativo) y pie | Las FAQ funcionan sin JavaScript; el pie no usa caja blanca ni viñetas por defecto |
| **R6** | QA visual y técnica | Ver checklist B.11 |

---

## B.11 Checklist de aceptación final

- [ ] Capturas en 360, 390, 768 y 1280 px sin desbordamientos ni texto tapado.
- [ ] Nunca hay más de un botón de agendar visible en móvil.
- [ ] Con `whatsappConfirmed: false`, todos los botones de WhatsApp pasan a llamada.
- [ ] La tarjeta de ortóptica no tiene botón de agendar y muestra las dos franjas de hora y la nota.
- [ ] El efecto de enfoque: una sola vez, solo en la frase de campaña, desactivado con movimiento reducido.
- [ ] El `h1` es nítido y sigue siendo `Ocnilentes, tu óptica en Cali` (leído de la config).
- [ ] No hay datos de negocio escritos a mano en componentes (revisar con búsqueda de texto).
- [ ] SEO, JSON-LD, sitemap y pruebas anteriores siguen pasando sin cambios.
- [ ] Lighthouse móvil: Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95, Best Practices ≥ 90 (meta orientativa).
- [ ] Contraste verificado en todos los pares de color usados para texto.
- [ ] Ningún asset tomado de capturas del PDF; los pendientes están marcados con `TODO(pending)` y en `docs/PENDIENTES.md`.

---

## B.12 Pendientes de assets (agregar a `docs/PENDIENTES.md`)

| # | Pendiente | Responsable |
|---|---|---|
| 18 | OCNI en archivo original con fondo transparente, poses saludo, pregunta y pulgar arriba | Cliente / diseñador |
| 19 | Isotipo y formas curvas en SVG | Cliente / diseñador |
| 20 | Logo en blanco en SVG | Cliente / diseñador |
| 21 | Confirmación de colores oficiales (los actuales son estimados) | Cliente / diseñador |

---

## B.13 Regla persistente adicional para Cursor

Agregar al final de `.cursor/rules/project.mdc`:

```md
- Diseño: seguir el Anexo B. Hero oscuro con efecto de enfoque solo en la frase de campaña; el resto, quieto y sobrio.
- Un solo botón de agendar visible a la vez en móvil. Toda la lógica de botones vive en resolveBookingCta().
- Prohibido: viñetas por defecto, tarjetas idénticas con la misma sombra, texto dentro de imágenes, logo en caja blanca, etiquetas en mayúsculas, separadores con punto medio, flechas en botones, animaciones de entrada por sección.
- cyan nunca como color de texto sobre fondo claro; aqua solo sobre fondos oscuros.
- Respetar prefers-reduced-motion en todo movimiento.
```
