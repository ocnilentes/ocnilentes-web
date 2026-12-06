Trabaja en @ocnilentes-web (rama `Dashboard`). Es el panel interno de una óptica (Ocnilentes),
Angular 22 con componentes standalone.

## Fuentes (en este orden de prioridad)
1. Marca: @docs/marca/MARCA.md + los PNG de docs/marca/ (logo, isotipo, colores, frases, mascota OCNI).
   Manda en COLORES, LOGO, TIPOGRAFÍA y TONO.
2. Diseño de referencia: capturas en @docs/diseño/ (login, vista "Visitas", 3 modales).
   Manda en ESTRUCTURA y LAYOUT. Viene de otro proyecto mío (inmobiliaria "milloft"):
   copia la estructura, nunca su logo, sus textos ni sus fotos, y reemplaza su azul por la paleta de marca.
3. Plan: @PLAN-ocnilentes-web.md, sección 11 (roles, rutas, API). El Anexo B queda superado
   por la marca nueva en colores; conserva sus reglas de accesibilidad y de "qué no hacer".
4. Código actual: src/app/features/panel/ (shell, login, home, citas, ordenes) y src/app/panel/.

## Lo que no se negocia
No cambies el contrato de API (11.5), los permisos por rol (11.1) ni las reglas de datos del paciente.
Si diseño o marca chocan con eso, márcalo como conflicto en el plan con tu recomendación.

## Correspondencia diseño → panel (validar y completar)
1. Shell: barra superior (logo Ocnilentes, campana, "Hola, {nombre}" con menú) + barra lateral
   (avatar con iniciales, nombre, rol, módulos según el rol, "Cerrar sesión" abajo).
   Barra lateral en `--brand-navy`/`--brand-deep` con ítem activo en `--brand-blue`, o clara: propón.
2. Login: diseño partido. Izquierda: logo + eslogan, solo usuario, contraseña con mostrar/ocultar
   y "Ingresar". Sin registro, login social ni términos. Derecha: panel en `--brand-deep` con forma
   decorativa del isotipo y OCNI (pose de bienvenida) en lugar de la foto del edificio.
3. Vista tipo "Visitas" → /panel/citas: tabla con encabezado, ordenable por hora, paginación.
   Columnas reales: hora, nombre, teléfono, cédula, consultorio, asistencia (no hay correo).
   Selector de la esquina = filtro de consultorio (solo ADMIN) + control hoy/hoy+4.
   Asistencia como etiqueta de solo lectura (la API no permite editarla).
4. Misma tabla → listado de /panel/ordenes con el interruptor No/Sí como "¿Entregada?".
   Pasar a Sí abre el modal de confirmación; tras el PATCH, modal de éxito. ENTREGADA no se revierte.
5. Modal: UN componente reutilizable con variantes success / danger / error
   (ícono o pose de OCNI, título, texto, botón secundario con borde + botón principal).
   Uso actual: confirmar entrega (success) y error de red con "Volver a intentar" (error).
   Danger queda lista sin uso. Accesible: role="dialog", aria-modal, foco atrapado, Esc, devolver el foco.
6. Estados vacíos ("No hay citas en este rango", "Sigue en el laboratorio o no existe") con una pose de OCNI.

## Estilo
- Tokens de MARCA.md como variables CSS. Decide y justifica si aplican solo al panel o a todo el sitio.
- Del diseño de referencia toma: radios grandes, botones tipo píldora, campos con fondo suave,
  tarjetas blancas sobre `--brand-bg`, titulares grandes en ExtraBold.
- Contraste AA: nunca `--brand-cyan` ni `--brand-aqua` como texto sobre fondo claro.
- Panel sobrio: OCNI solo en login, modales y estados vacíos; nada de desenfoques ni juegos tipográficos.

## Entregable de ESTA tarea: solo un plan, sin escribir código
Escribe docs/PLAN-REDISENO-DASHBOARD.md con:
a) Inventario de cada captura: componentes y estados.
b) Tabla: elemento del diseño → archivo actual → cambio → esfuerzo (S/M/L).
c) Tokens finales (de MARCA.md) y dónde se definen.
d) Assets: cuáles sirven tal cual, cuáles hay que recortar u optimizar (WebP, tamaño)
   y cuáles pedir al diseñador (SVG del isotipo, poses individuales de OCNI).
e) Conflictos entre marca, diseño, plan y API, con tu recomendación.
f) Fases pequeñas de implementación, cada una verificable con `npm run build` + `npm test`.
g) Funcionalidades nuevas (abajo).
Luego detente y espera mi aprobación.

## Funcionalidades nuevas (solo proponer)
Entre 5 y 8 ideas para una óptica. Obligatoria: reporte mensual de órdenes (cantidad, ventas,
costo, utilidad, por laboratorio y tipo de lente, entregadas vs. pendientes, exportable a CSV/PDF)
como opción del menú lateral para ADMIN.
Para cada idea: valor, rol, endpoints nuevos en Agendify, esfuerzo y riesgo de privacidad
(datos de salud y de menores, Ley 1581/2012).

## Restricciones
- Sin librerías UI nuevas salvo que lo justifiques.
- Un solo h1 por pantalla, español (Colombia), responsive: en móvil la barra lateral se vuelve
  menú desplegable y la tabla, tarjetas.
- No inventes doctoras, sedes, laboratorios ni precios; usa los datos demo-*.
- Los datos de contacto de MARCA.md se verifican contra src/app/brands/ocnilentes.ts antes de usarlos.
