import demoFile from './demo-users.json' with { type: 'json' };
import { Consultorio, PanelRole, PanelUser, StaffUser } from './panel.models';

interface DemoAccount {
  usuario: string;
  contrasena: string;
  id: string;
  nombre: string;
  rol: PanelRole;
  consultorio?: Consultorio;
}

const accounts = demoFile.usuarios as DemoAccount[];

export function findDemoUser(usuario: string, contrasena: string): PanelUser | null {
  const account = accounts.find(
    (item) => item.usuario === usuario.trim() && item.contrasena === contrasena,
  );
  if (!account) {
    return null;
  }
  return {
    id: account.id,
    nombre: account.nombre,
    rol: account.rol,
    consultorio: account.consultorio,
  };
}

export function demoUsernames(): string[] {
  return accounts.map((account) => account.usuario);
}

/** Lista de ejemplo del módulo «Usuarios» cuando el servidor no responde (sin contraseñas). */
export function demoStaffUsers(): StaffUser[] {
  return accounts
    .map((account) => ({
      id: account.id,
      usuario: account.usuario,
      nombre: account.nombre,
      rol: account.rol,
      ...(account.consultorio ? { consultorio: account.consultorio } : {}),
      activo: true,
    }))
    .sort((left, right) => left.usuario.localeCompare(right.usuario));
}
