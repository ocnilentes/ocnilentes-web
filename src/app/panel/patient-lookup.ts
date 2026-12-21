import { PatientLookup } from './panel.models';
import { displayPhone } from './panel-wire';

/** Estado de la búsqueda por cédula de una fila de la agenda. */
export type LookupState =
  { estado: 'buscando' } | { estado: 'listo'; paciente: PatientLookup } | { estado: 'error' };

/** Datos de la fila que se pueden autocompletar. `auto`: los que puso la búsqueda y nadie editó. */
export interface PatientFields {
  nombre: string;
  telefono: string;
  auto: { nombre?: boolean; telefono?: boolean };
}

export interface PatientNotice {
  tono: 'buscando' | 'registrado' | 'nuevo' | 'error';
  texto: string;
  /** Lo escrito no coincide con lo registrado: se ofrece «Usar datos». */
  reemplazable: boolean;
}

/** Pone los datos del paciente en los campos vacíos; con `reemplazar`, también sobre lo escrito. */
export function fillPatient(
  fila: PatientFields,
  paciente: PatientLookup,
  reemplazar = false,
): PatientFields {
  const next: PatientFields = {
    nombre: fila.nombre,
    telefono: fila.telefono,
    auto: { ...fila.auto },
  };
  for (const campo of ['nombre', 'telefono'] as const) {
    const valor = paciente[campo];
    if (valor && valor !== fila[campo] && (reemplazar || !fila[campo].trim())) {
      next[campo] = valor;
      next.auto[campo] = true;
    }
  }
  return next;
}

/** Quita lo autocompletado que nadie editó. Lo escrito a mano se queda. */
export function clearAutofill(fila: PatientFields): PatientFields {
  return {
    nombre: fila.auto.nombre ? '' : fila.nombre,
    telefono: fila.auto.telefono ? '' : fila.telefono,
    auto: {},
  };
}

export function patientNotice(
  busqueda: LookupState | null,
  fila: { nombre: string; telefono: string },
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
  if (
    differs(fila.nombre, paciente.nombre, sameName) ||
    differs(fila.telefono, paciente.telefono, samePhone)
  ) {
    return {
      tono: 'registrado',
      texto: `✓ Registrado como ${paciente.nombre}`,
      reemplazable: true,
    };
  }
  const faltaCelular = !paciente.telefono && !fila.telefono.trim();
  return {
    tono: 'registrado',
    texto: faltaCelular ? '✓ Paciente registrado · falta el celular' : '✓ Paciente registrado',
    reemplazable: false,
  };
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
