import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../panel/auth.service';
import { apiErrorCode, apiErrorMessage } from '../../panel/auth.interceptor';
import { PanelApi } from '../../panel/panel-api.service';
import { newPasswordErrors } from '../../panel/staff-users';
import { modulesFor } from '../../panel/panel-access';
import { NoIndex } from '../../panel/no-index';
import { initialsOf, roleLabel } from '../../panel/panel-text';
import { SessionStore } from '../../panel/session.store';
import { BrandLogo } from '../../shared/brand-logo';
import { Modal } from '../../shared/modal';

const NAV_KEY = 'ocnilentes.panel.nav-collapsed';

type PasswordField = 'actual' | 'nueva' | 'confirmacion';
const EMPTY_PASSWORD: Record<PasswordField, string> = { actual: '', nueva: '', confirmacion: '' };

@Component({
  selector: 'app-panel-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, BrandLogo, Modal],
  templateUrl: './panel-shell.html',
  styleUrl: './panel-shell.css',
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape()',
  },
})
export class PanelShell {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PanelApi);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionStore);

  /** Escritorio: barra lateral angosta (solo íconos). Se recuerda en la sesión. */
  protected readonly collapsed = signal(readCollapsed());
  /** Móvil: cajón lateral abierto. */
  protected readonly drawerOpen = signal(false);
  protected readonly userMenuOpen = signal(false);

  /** «Cambiar contraseña» del menú del usuario (todos los roles). */
  protected readonly passwordModal = signal<'closed' | 'form' | 'done'>('closed');
  protected readonly passwordForm = signal<Record<PasswordField, string>>(EMPTY_PASSWORD);
  protected readonly passwordErrors = signal<Partial<Record<PasswordField, string>>>({});
  protected readonly passwordError = signal('');
  protected readonly passwordSending = signal(false);

  protected readonly modules = computed(() => {
    const rol = this.session.usuario()?.rol;
    return rol ? modulesFor(rol) : [];
  });
  protected readonly roleName = computed(() => {
    const rol = this.session.usuario()?.rol;
    return rol ? roleLabel(rol) : '';
  });
  protected readonly initials = computed(() => initialsOf(this.session.usuario()?.nombre));

  private readonly userMenu = viewChild<ElementRef<HTMLElement>>('userMenu');
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');

  constructor() {
    inject(NoIndex).apply('Panel');
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.drawerOpen.set(false);
        this.userMenuOpen.set(false);
      });
  }

  protected toggleNav(): void {
    this.collapsed.update((value) => !value);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(NAV_KEY, this.collapsed() ? '1' : '0');
    }
  }

  protected toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
  }

  protected closeDrawer(): void {
    if (!this.drawerOpen()) {
      return;
    }
    this.drawerOpen.set(false);
    this.menuButton()?.nativeElement.focus();
  }

  protected toggleUserMenu(): void {
    this.userMenuOpen.update((open) => !open);
  }

  protected onDocumentClick(event: MouseEvent): void {
    const menu = this.userMenu()?.nativeElement;
    if (this.userMenuOpen() && menu && !menu.contains(event.target as Node)) {
      this.userMenuOpen.set(false);
    }
  }

  protected onEscape(): void {
    if (this.userMenuOpen()) {
      this.userMenuOpen.set(false);
      return;
    }
    this.closeDrawer();
  }

  protected openPasswordModal(): void {
    this.userMenuOpen.set(false);
    this.passwordForm.set(EMPTY_PASSWORD);
    this.passwordErrors.set({});
    this.passwordError.set('');
    this.passwordModal.set('form');
  }

  protected closePasswordModal(): void {
    if (!this.passwordSending()) {
      this.passwordModal.set('closed');
    }
  }

  protected setPasswordField(field: PasswordField, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.passwordForm.update((form) => ({ ...form, [field]: value }));
    this.passwordErrors.update(({ [field]: _removed, ...rest }) => rest);
    this.passwordError.set('');
  }

  protected onPasswordEnter(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      event.preventDefault();
      this.submitPassword();
    }
  }

  protected submitPassword(): void {
    if (this.passwordSending()) {
      return;
    }
    const { actual, nueva, confirmacion } = this.passwordForm();
    const { contrasena, confirmacion: mismatch } = newPasswordErrors(nueva, confirmacion);
    const errors = {
      ...(actual ? {} : { actual: 'Escribe tu contraseña actual.' }),
      ...(contrasena ? { nueva: contrasena } : {}),
      ...(mismatch ? { confirmacion: mismatch } : {}),
    };
    if (Object.keys(errors).length > 0) {
      this.passwordErrors.set(errors);
      return;
    }
    if (this.session.token() === 'demo') {
      this.passwordError.set('En el modo de ejemplo (sin servidor) no se puede cambiar la contraseña.');
      return;
    }
    this.passwordSending.set(true);
    this.api.changeOwnPassword({ actual, nueva }).subscribe({
      next: () => {
        this.passwordSending.set(false);
        this.passwordModal.set('done');
      },
      error: (error: unknown) => {
        this.passwordSending.set(false);
        const message = apiErrorMessage(error, 'No pudimos cambiar la contraseña. Inténtalo de nuevo.');
        const code = apiErrorCode(error);
        if (code === 'INVALID_CURRENT_PASSWORD') {
          this.passwordErrors.set({ actual: message });
        } else if (code === 'INVALID_PASSWORD') {
          this.passwordErrors.set({ nueva: message });
        } else {
          this.passwordError.set(message);
        }
      },
    });
  }

  protected logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/panel/login');
  }
}

function readCollapsed(): boolean {
  if (typeof sessionStorage === 'undefined') {
    return false;
  }
  return sessionStorage.getItem(NAV_KEY) === '1';
}
