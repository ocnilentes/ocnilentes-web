/**
 * Reglas del formulario de usuarios. Son las mismas que valida Agendify (docs/PANEL-API-CONTRACT.md,
 * sección Users): aquí solo sirven para avisar antes de enviar; el servidor es quien las hace cumplir.
 */
import { apiErrorCode } from './auth.interceptor';
import {
  Consultorio,
  CreateStaffUserRequest,
  StaffRole,
  StaffUser,
  UpdateStaffUserRequest,
} from './panel.models';

export type UserField = 'usuario' | 'nombre' | 'rol' | 'consultorio' | 'contrasena' | 'confirmacion';
export type FieldErrors = Partial<Record<UserField, string>>;

export interface UserFormValue {
  usuario: string;
  nombre: string;
  rol: StaffRole | '';
  consultorio: Consultorio | '';
  contrasena: string;
  confirmacion: string;
}

const USERNAME = /^[a-z0-9._-]{3,60}$/;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;
export const NAME_MAX = 120;

/** El servidor guarda el usuario en minúsculas. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameError(raw: string): string | null {
  const value = normalizeUsername(raw);
  if (!value) {
    return 'Escribe el usuario.';
  }
  return USERNAME.test(value)
    ? null
    : 'Usa de 3 a 60 caracteres: letras sin tilde, números, punto, guion o guion bajo.';
}

export function nameError(raw: string): string | null {
  const value = raw.trim();
  if (!value) {
    return 'Escribe el nombre.';
  }
  return value.length > NAME_MAX ? `El nombre admite máximo ${NAME_MAX} caracteres.` : null;
}

export function passwordError(value: string): string | null {
  if (!value) {
    return 'Escribe la contraseña.';
  }
  return value.length < PASSWORD_MIN || value.length > PASSWORD_MAX
    ? `La contraseña debe tener de ${PASSWORD_MIN} a ${PASSWORD_MAX} caracteres.`
    : null;
}

/** Contraseña nueva + confirmación. */
export function newPasswordErrors(contrasena: string, confirmacion: string): FieldErrors {
  const errors: FieldErrors = {};
  const password = passwordError(contrasena);
  if (password) {
    errors.contrasena = password;
  } else if (contrasena !== confirmacion) {
    errors.confirmacion = 'Las contraseñas no coinciden.';
  }
  return errors;
}

function roleErrors(value: Pick<UserFormValue, 'rol' | 'consultorio'>, allowed: StaffRole[]): FieldErrors {
  if (!value.rol || !allowed.includes(value.rol)) {
    return { rol: 'Elige un rol.' };
  }
  if (value.rol === 'DOCTOR' && value.consultorio !== 'A' && value.consultorio !== 'B') {
    return { consultorio: 'Elige el consultorio de la doctora.' };
  }
  return {};
}

function hasErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}

export function newUserRequest(
  value: UserFormValue,
  allowed: StaffRole[],
): { payload: CreateStaffUserRequest } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  const usuario = usernameError(value.usuario);
  const nombre = nameError(value.nombre);
  if (usuario) {
    errors.usuario = usuario;
  }
  if (nombre) {
    errors.nombre = nombre;
  }
  Object.assign(errors, roleErrors(value, allowed), newPasswordErrors(value.contrasena, value.confirmacion));
  if (hasErrors(errors)) {
    return { errors };
  }
  const rol = value.rol as StaffRole;
  return {
    payload: {
      usuario: normalizeUsername(value.usuario),
      contrasena: value.contrasena,
      nombre: value.nombre.trim(),
      rol,
      ...(rol === 'DOCTOR' ? { consultorio: value.consultorio as Consultorio } : {}),
    },
  };
}

/**
 * Solo los campos que cambiaron. `self`: el usuario logueado no puede cambiar su propio rol.
 * Sin cambios devuelve `changes: {}`.
 */
export function userChanges(
  original: StaffUser,
  value: Pick<UserFormValue, 'nombre' | 'rol' | 'consultorio'>,
  allowed: StaffRole[],
  self: boolean,
): { changes: UpdateStaffUserRequest } | { errors: FieldErrors } {
  const errors: FieldErrors = {};
  const nombre = nameError(value.nombre);
  if (nombre) {
    errors.nombre = nombre;
  }
  const rolValue = self ? (original.rol as StaffRole) : value.rol;
  // El propio rol (que puede no estar entre los asignables) no se valida contra la lista.
  Object.assign(errors, roleErrors({ ...value, rol: rolValue }, self ? [rolValue as StaffRole] : allowed));
  if (hasErrors(errors)) {
    return { errors };
  }
  const rol = rolValue as StaffRole;
  const changes: UpdateStaffUserRequest = {};
  if (value.nombre.trim() !== original.nombre) {
    changes.nombre = value.nombre.trim();
  }
  if (rol !== original.rol) {
    changes.rol = rol;
  }
  if (rol === 'DOCTOR' && (changes.rol || value.consultorio !== original.consultorio)) {
    changes.consultorio = value.consultorio as Consultorio;
  }
  return { changes };
}

const FIELD_FOR_CODE: Record<string, UserField> = {
  USERNAME_TAKEN: 'usuario',
  INVALID_USERNAME: 'usuario',
  INVALID_NAME: 'nombre',
  OFFICE_REQUIRED: 'consultorio',
  INVALID_PASSWORD: 'contrasena',
};

/** Campo del formulario al que pertenece un error del servidor, o null si es general. */
export function fieldForError(error: unknown): UserField | null {
  const code = apiErrorCode(error);
  return code ? (FIELD_FOR_CODE[code] ?? null) : null;
}

export function sortByUsername(users: StaffUser[]): StaffUser[] {
  return [...users].sort((left, right) => left.usuario.localeCompare(right.usuario));
}
