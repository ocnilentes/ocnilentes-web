# Marca Ocnilentes — rebranding

Fuente: `Ocnilentes.pdf` (presentación de rebranding, 11 páginas). Colores y fuentes
extraídos directamente del PDF (no estimados a ojo).

## Logo

- **Isotipo**: dos formas entrelazadas con degradado, evoca visión/lente/enfoque sin dibujar un ojo.
  - Archivo: `isotipo.png` (fondo transparente). **Baja resolución** (fuente de 180 px en el PDF):
    sirve para prototipo; `TODO(pending)`: pedir al diseñador el SVG del isotipo.
- **Logotipo**: "Ocni" + "lentes" en Montserrat ExtraBold.
  - Fondo claro: "Ocni" `#071656`, "lentes" `#00B1E5`.
  - Fondo oscuro: "Ocni" `#FFFFFF`, "lentes" `#00B1E5`.
  - Se puede construir como texto/SVG con la fuente; no hace falta imagen.
- **Eslogan** bajo el logotipo, alineado a la derecha: «Precisión que inspira confianza»
  (Montserrat SemiBold, mismo color que "Ocni").
- Referencias visuales: `logo-horizontal-referencia.png`, `logo-fondo-oscuro-referencia.png`.

## Colores

| Token sugerido | Hex | Uso en el PDF |
|---|---|---|
| `--brand-navy` | `#071656` | "Ocni", títulos y texto principal sobre claro, fondo de la bolsa |
| `--brand-deep` | `#132795` | Fondos oscuros de página |
| `--brand-blue` | `#2D68F9` | Acento principal ("que evoluciona", globo de OCNI, "Rebranding") |
| `--brand-cyan` | `#00B1E5` | "lentes" del logotipo |
| `--brand-aqua` | `#4DFFF6` | Acento sobre fondo oscuro (titulares, recuadros) |
| `--brand-bg` | `#F3F9FF` | Fondo claro de todas las páginas |
| `--brand-on-dark` | `#F3FAFF` | Texto de párrafo sobre fondo oscuro |

Degradados del isotipo y de las formas decorativas de las esquinas:
- Azul: `#2D68F9 → #142796`
- Cian: `#00B1E5 → #4DFFF6`

Contraste (WCAG AA):
- `#071656` sobre `#F3F9FF`: excelente, usar para texto.
- `#2D68F9` sobre blanco y blanco sobre `#2D68F9`: ~4.7:1, válido para texto y botones.
- `#00B1E5` y `#4DFFF6` sobre claro: **no** usar como color de texto (regla ya existente del plan).
  Sobre `#071656`/`#132795` sí.

## Tipografía

Montserrat (ya es la del Anexo B): ExtraBold para titulares y logotipo, Bold/SemiBold para
subtítulos y botones, Regular para párrafos.

## Elementos gráficos

- Formas curvas decorativas en esquinas (superior izquierda azul, inferior derecha cian), recortes
  del isotipo. Uso moderado: una por pantalla como máximo.
- Titulares en dos líneas: primera en `--brand-navy`, segunda más grande en `--brand-blue`
  (sobre oscuro: blanco + `--brand-aqua`). Ej.: «Una identidad / que evoluciona.»
- Efecto de desenfoque en tipografía (bolsa «¡Míralo Bien!»): juego con la salud visual,
  solo para piezas de marketing, nunca en texto funcional.

## Frases y tono

- Eslogan: **«Precisión que inspira confianza»**.
- «Hay mucho por Descubrir — ¡Míralo Bien!»
- «Agenda tu cita»
- «El lado más cercano de Ocnilentes»
- «Hola soy Ocni»
- «Una identidad que evoluciona.»
- Tono: actual, moderno, cercano, confiable; relajado y amigable en voz de OCNI,
  sobrio y profesional en el panel interno.

## Mascota: OCNI

- `ocni-mascota.png`: hoja con 15 poses/expresiones (pulgar arriba, doctor con tabla,
  soporte con audífonos, pensativo «?», sorprendido, ojos de corazón, guiño, carta optométrica…).
  Los bordes tienen halo del recorte; `TODO(pending)`: pedir cada pose como PNG/WebP individual.
- Uso previsto por la marca: redes, contenidos interactivos y la imagen del canal de WhatsApp.
- Uso sugerido en la web: estados vacíos, modales de éxito/error, login. No en tablas ni formularios.

## Datos de contacto que aparecen en el PDF

315 219 19 38 · Centro Comercial Petecuy, Local 119 Torre A, Calle 15 No 8-103 (Cali) ·
@ocnilentes_cali · ocnilentes@yahoo.com
(Verificar contra `src/app/brands/ocnilentes.ts` antes de usarlos; el plan prohíbe inventar datos.)
