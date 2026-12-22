import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { canOpen, modulesFor } from './panel-access';
import { PanelPath } from './panel.models';
import { SessionStore } from './session.store';

export const guestGuard: CanActivateFn = () => {
  const session = inject(SessionStore);
  return session.usuario() ? inject(Router).createUrlTree(['/panel']) : true;
};

export const homeRedirect: CanActivateFn = () => {
  const usuario = inject(SessionStore).usuario();
  const router = inject(Router);
  if (!usuario) {
    return router.createUrlTree(['/panel', 'login']);
  }
  // Sin módulos (rol desconocido): se queda en el inicio del panel, que explica el motivo.
  const first = modulesFor(usuario.rol)[0];
  return first ? router.createUrlTree(['/panel', first.path]) : true;
};

export const authGuard: CanActivateFn = () => {
  const session = inject(SessionStore);
  return session.usuario() ? true : inject(Router).createUrlTree(['/panel', 'login']);
};

export const roleGuard: CanActivateFn = (route) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  const usuario = session.usuario();
  if (!usuario) {
    return router.createUrlTree(['/panel', 'login']);
  }
  const path = route.routeConfig?.path;
  if (isPanelPath(path)) {
    return canOpen(usuario.rol, path) ? true : router.createUrlTree(['/panel']);
  }
  return router.createUrlTree(['/panel']);
};

const PANEL_PATHS: readonly PanelPath[] = ['citas', 'bloqueos', 'horarios', 'ordenes', 'usuarios', 'vendedores', 'reportes'];

function isPanelPath(path: string | undefined): path is PanelPath {
  return (PANEL_PATHS as readonly string[]).includes(path ?? '');
}
