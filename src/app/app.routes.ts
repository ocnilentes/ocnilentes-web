import { Routes } from '@angular/router';
import { authGuard, guestGuard, homeRedirect, roleGuard } from './panel/panel.guards';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/home/home').then((module) => module.Home),
  },
  {
    path: 'estado-orden',
    loadComponent: () => import('./features/estado-orden/estado-orden').then((module) => module.EstadoOrden),
  },
  {
    path: 'panel/login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/panel/login/panel-login').then((module) => module.PanelLogin),
  },
  {
    path: 'panel',
    canActivate: [authGuard],
    loadComponent: () => import('./features/panel/panel-shell').then((module) => module.PanelShell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [homeRedirect],
        loadComponent: () => import('./features/panel/home/panel-home').then((module) => module.PanelHome),
      },
      {
        path: 'citas',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/citas/panel-citas').then((module) => module.PanelCitas),
      },
      {
        path: 'bloqueos',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/bloqueos/panel-bloqueos').then((module) => module.PanelBloqueos),
      },
      {
        path: 'horarios',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/horarios/panel-horarios').then((module) => module.PanelHorarios),
      },
      {
        path: 'ordenes',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/ordenes/panel-ordenes').then((module) => module.PanelOrdenes),
      },
      {
        path: 'usuarios',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/usuarios/panel-usuarios').then((module) => module.PanelUsuarios),
      },
      {
        path: 'vendedores',
        canActivate: [roleGuard],
        loadComponent: () =>
          import('./features/panel/vendedores/panel-vendedores').then((module) => module.PanelVendedores),
      },
      {
        path: 'reportes',
        canActivate: [roleGuard],
        loadComponent: () => import('./features/panel/reportes/panel-reportes').then((module) => module.PanelReportes),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'comisiones' },
          {
            path: 'comisiones',
            loadComponent: () =>
              import('./features/panel/comisiones/panel-comisiones').then((module) => module.PanelComisiones),
          },
          {
            path: 'asistencia',
            loadComponent: () =>
              import('./features/panel/asistencia/panel-asistencia').then((module) => module.PanelAsistencia),
          },
        ],
      },
      // Dirección anterior del reporte (enlaces guardados).
      { path: 'comisiones', redirectTo: 'reportes/comisiones' },
    ],
  },
];
