import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { modulesFor } from '../../../panel/panel-access';
import { SessionStore } from '../../../panel/session.store';

/**
 * Módulo Reportes: una pestaña por reporte y el reporte elegido debajo.
 * Un reporte nuevo es una entrada más en `REPORTES.children` (panel-access) y una ruta hija.
 */
@Component({
  selector: 'app-panel-reportes',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './panel-reportes.html',
  styleUrl: './panel-reportes.css',
})
export class PanelReportes {
  private readonly session = inject(SessionStore);

  protected readonly reports = computed(() => {
    const rol = this.session.usuario()?.rol;
    return (rol ? modulesFor(rol) : []).find((module) => module.path === 'reportes')?.children ?? [];
  });
}
