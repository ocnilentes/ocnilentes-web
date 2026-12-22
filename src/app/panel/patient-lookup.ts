import { PatientLookup } from './panel.models';
import { displayPhone } from './panel-wire';

/** Estado de la búsqueda por cédula de una fila de la agenda. */
export type LookupState =
  { estado: 'buscando' } | { estado: 'listo'; paciente: PatientLookup } | { estado: 'error' };

/**
 * Datos de la fila que se pueden autocompletar. `auto`: los que puso la búsqueda y nadie editó; la
 * marca sigue mientras el campo espera, vacío, la búsqueda de la cédula corregida.
 */
export interface PatientFields {
  nombre: string;
  telefono: string;
  auto: { nombre?: boolean; telefono?: boolean };
  /** El teléfono ya estaba cuando se puso el nombre de un paciente sin celular: puede ser de otro. */
  telefonoPorConfirmar?: boolean;
}

export interface PatientNotice {
  tono: 'buscando' | 'registrado' | 'nuevo' | 'error';
  texto: string;
  /** Lo escrito no coincide con lo registrado: se ofrece «Usar datos». */
  reemplazable: boolean;
}

/**
 * Pone los datos del paciente en los campos vacíos; con `reemplazar`, también sobre lo escrito. Si
 * algo escrito es de otra persona no llena nada: una fila nunca mezcla datos de dos pacientes.
 */
export function fillPatient(
  fila: PatientFields,
  paciente: PatientLookup,
  reemplazar = false,
): PatientFields {
  const next: PatientFields = {
    nombre: fila.nombre,
    telefono: fila.telefono,
    auto: { ...fila.auto },
    telefonoPorConfirmar: fila.telefonoPorConfirmar,
  };
  if (!reemplazar && conflicts(fila, paciente)) {
    return next;
  }
  for (const campo of ['nombre', 'telefono'] as const) {
    const valor = paciente[campo];
    if (valor && valor !== fila[campo] && (reemplazar || !fila[campo].trim())) {
      next[campo] = valor;
      next.auto[campo] = true;
    }
  }
  if (next.nombre !== fila.nombre && !paciente.telefono) {
    next.telefonoPorConfirmar = !!fila.telefono.trim();
  }
  return next;
}

/**
 * Quita lo autocompletado que nadie editó; lo escrito a mano se queda. Con `guardado`, en su lugar
 * vuelven los datos de la cita.
 */
export function clearAutofill(
  fila: PatientFields,
  guardado?: { nombre: string; telefono: string },
): PatientFields {
  return {
    nombre: fila.auto.nombre ? (guardado?.nombre ?? '') : fila.nombre,
    telefono: fila.auto.telefono ? (guardado?.telefono ?? '') : fila.telefono,
    auto: guardado ? {} : fila.auto,
    telefonoPorConfirmar: false,
  };
}

export function patientNotice(
  busqueda: LookupState | null,
  fila: Omit<PatientFields, 'auto'> & Partial<PatientFields>,
): PatientNotice | null {
  if (!busqueda) {
    return null;
  }
  if (busqueda.estado === 'buscando') {
    return { tono: 'buscando', texto: 'Buscando…', reemplazable: false };
  }
  if (busqueda.estado === 'error') {
    return {
      tono: 'error',
      texto: 'No pudimos buscar, escribe los datos',
      reemplazable: false,
    };
  }
  const { paciente } = busqueda;
  if (!paciente.encontrado) {
    return { tono: 'nuevo', texto: 'Paciente nuevo', reemplazable: false };
  }
  if (conflicts(fila, paciente)) {
    return {
      tono: 'registrado',
      texto: `✓ Registrado como ${paciente.nombre}`,
      reemplazable: true,
    };
  }
  let texto = '✓ Paciente registrado';
  if (!paciente.telefono && !fila.telefono.trim()) {
    texto += ' · falta el celular';
  } else if (fila.telefonoPorConfirmar) {
    texto += ' · falta confirmar el celular';
  } else if (fila.auto?.telefono) {
    // El bot guarda el último WhatsApp que usó esa cédula: puede ser de un familiar.
    texto += ' · confirma el celular';
  }
  return { tono: 'registrado', texto, reemplazable: false };
}

/** Lo escrito en la fila es de otra persona. */
function conflicts(fila: Omit<PatientFields, 'auto'>, paciente: PatientLookup): boolean {
  return (
    differs(fila.nombre, paciente.nombre, sameName) ||
    differs(fila.telefono, paciente.telefono, samePhone)
  );
}

/** Solo hay diferencia si los dos lados tienen algo. */
function differs(
  escrito: string,
  registrado: string,
  same: (left: string, right: string) => boolean,
): boolean {
  return !!escrito.trim() && !!registrado && !same(escrito, registrado);
}

/** Mayúsculas, tildes y espacios de más no cuentan como otro nombre. */
function sameName(left: string, right: string): boolean {
  const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
  return clean(left).localeCompare(clean(right), 'es', { sensitivity: 'base' }) === 0;
}

function samePhone(left: string, right: string): boolean {
  const clean = (value: string) => displayPhone(value.replace(/[\s+-]/g, ''));
  return clean(left) === clean(right);
}
