import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { modulesFor } from '../../../panel/panel-access';
import { NO_ACCESS_MESSAGE } from '../../../panel/panel-text';
import { SessionStore } from '../../../panel/session.store';

@Component({
  selector: 'app-panel-home',
  imports: [RouterLink],
  templateUrl: './panel-home.html',
})
export class PanelHome {
  private readonly session = inject(SessionStore);
  protected readonly modules = computed(() => {
    const rol = this.session.usuario()?.rol;
    return rol ? modulesFor(rol) : [];
  });
  protected readonly noAccess = computed(() => this.session.usuario()?.rol === 'SIN_ACCESO');
  protected readonly NO_ACCESS_MESSAGE = NO_ACCESS_MESSAGE;
}
