import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../panel/auth.service';
import { demoUsernames } from '../../../panel/demo-users';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { NoIndex } from '../../../panel/no-index';
import { BrandLogo } from '../../../shared/brand-logo';

@Component({
  selector: 'app-panel-login',
  imports: [ReactiveFormsModule, RouterLink, BrandLogo],
  templateUrl: './panel-login.html',
  styleUrl: './panel-login.css',
})
export class PanelLogin {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly formBuilder = inject(FormBuilder);

  protected readonly demoAccounts = demoUsernames();
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly showPassword = signal(false);
  protected readonly form = this.formBuilder.nonNullable.group({
    usuario: ['', Validators.required],
    contrasena: ['', Validators.required],
  });

  constructor() {
    inject(NoIndex).apply('Ingreso del personal');
  }

  protected togglePassword(): void {
    this.showPassword.update((value) => !value);
  }

  protected invalid(name: 'usuario' | 'contrasena'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  protected submit(): void {
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.errorMessage.set('');
    const { usuario, contrasena } = this.form.getRawValue();
    this.auth.login(usuario, contrasena).subscribe({
      next: () => void this.router.navigateByUrl('/panel'),
      error: (error: unknown) => {
        this.submitting.set(false);
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.errorMessage.set('Revisa el usuario y la contraseña.');
          return;
        }
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos ingresar. Inténtalo de nuevo.'));
      },
    });
  }
}
