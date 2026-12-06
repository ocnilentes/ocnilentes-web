import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BrandLogo } from '../../shared/brand-logo';
import { PanelApi } from '../../panel/panel-api.service';
import { apiErrorMessage } from '../../panel/auth.interceptor';
import { NoIndex } from '../../panel/no-index';
import { ORDER_ABSENT_MESSAGE, publicStatusMessage } from '../../panel/panel-text';

@Component({
  selector: 'app-estado-orden',
  imports: [ReactiveFormsModule, RouterLink, BrandLogo],
  templateUrl: './estado-orden.html',
})
export class EstadoOrden {
  private readonly api = inject(PanelApi);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly form = this.formBuilder.nonNullable.group({
    numeroOrden: ['', Validators.required],
  });
  protected readonly loading = signal(false);
  protected readonly message = signal('');
  protected readonly errorMessage = signal('');

  constructor() {
    inject(NoIndex).apply('Estado de tu orden');
  }

  protected submit(): void {
    const numeroOrden = this.form.controls.numeroOrden.value.trim();
    if (!numeroOrden) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.message.set('');
    this.errorMessage.set('');
    this.api.publicOrder(numeroOrden).subscribe({
      next: (body) => {
        this.loading.set(false);
        this.message.set(publicStatusMessage(body));
      },
      error: (error: unknown) => {
        this.loading.set(false);
        const status = (error as { status?: number }).status;
        if (status === 404) {
          this.message.set(ORDER_ABSENT_MESSAGE);
          return;
        }
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos consultar la orden. Inténtalo de nuevo.'));
      },
    });
  }
}
