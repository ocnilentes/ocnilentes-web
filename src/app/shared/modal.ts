import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  input,
  output,
  viewChild,
} from '@angular/core';

export type ModalVariant = 'success' | 'danger' | 'error';

let nextId = 0;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal de confirmación/resultado con la estructura del diseño de referencia
 * (docs/diseño/): ícono, título, texto y dos botones tipo píldora.
 *
 * - success: confirmar o informar un resultado. Botón principal relleno.
 * - danger: acción destructiva. La opción segura (cancelar) es la destacada.
 * - error: fallo de una acción, con «Volver a intentar».
 *
 * Accesible: role="dialog", aria-modal, foco atrapado, Esc cancela, el foco vuelve
 * al elemento que abrió el modal al cerrarse. El padre lo muestra con @if.
 * Si el contenido trae un campo con `data-autofocus`, el foco inicial va a ese campo.
 */
@Component({
  selector: 'app-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="backdrop" (click)="onBackdrop($event)">
      <div
        #dialog
        class="dialog"
        [class]="'is-' + variant()"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        [attr.aria-describedby]="bodyId"
        (keydown)="onKeydown($event)"
      >
        @switch (variant()) {
          @case ('success') {
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 2.8l2.2 1.6 2.7-.2.9 2.6 2.3 1.5-.8 2.6.8 2.6-2.3 1.5-.9 2.6-2.7-.2L12 21.2l-2.2-1.6-2.7.2-.9-2.6-2.3-1.5.8-2.6-.8-2.6 2.3-1.5.9-2.6 2.7.2Z"
                fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"
              />
              <path d="m8.6 12.2 2.3 2.3 4.5-4.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          }
          @case ('danger') {
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4.5 6.5h15M9.5 6.5V4.5h5v2M6.5 6.5l1 13h9l1-13M10 10.5v6M14 10.5v6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          }
          @case ('error') {
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7" />
              <path d="M8.5 16.5c1.8-2 5.2-2 7 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              <circle cx="9" cy="10" r="1.1" fill="currentColor" />
              <circle cx="15" cy="10" r="1.1" fill="currentColor" />
            </svg>
          }
        }
        <h2 [id]="titleId">{{ heading() }}</h2>
        <div class="body" [id]="bodyId"><ng-content /></div>
        <div class="actions" [class.single]="!cancelLabel()">
          @if (cancelLabel()) {
            <button
              #cancelButton
              type="button"
              class="cancel"
              [class.ghost]="variant() !== 'danger'"
              [disabled]="busy()"
              (click)="cancelled.emit()"
            >
              {{ cancelLabel() }}
            </button>
          }
          <button
            #confirmButton
            type="button"
            class="confirm"
            [class.ghost]="variant() === 'danger'"
            [disabled]="busy()"
            [attr.aria-busy]="busy()"
            (click)="confirmed.emit()"
          >
            {{ busy() ? busyLabel() : confirmLabel() }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 50;
      display: grid;
      place-items: center;
      padding: 1rem;
      background: rgba(7, 22, 86, 0.32);
      backdrop-filter: blur(6px);
      animation: fade 0.18s ease-out;
    }
    .dialog {
      outline: none;
      width: min(32rem, 100%);
      max-height: calc(100dvh - 2rem);
      overflow: auto;
      padding: 1.75rem;
      background: var(--surface);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-lg);
      animation: rise 0.22s ease-out;
    }
    .icon {
      width: 2.25rem;
      height: 2.25rem;
      color: var(--brand-blue);
    }
    .is-danger .icon,
    .is-error .icon {
      color: var(--danger);
    }
    h2 {
      margin: 0.6rem 0 0.4rem;
      font-size: clamp(1.4rem, 1.1rem + 1vw, 1.75rem);
      font-weight: 800;
      line-height: 1.2;
      color: var(--text);
    }
    .body {
      color: var(--muted);
    }
    .body ::ng-deep p {
      margin: 0 0 0.6rem;
    }
    .actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
      margin-top: 1.25rem;
    }
    .is-error .actions {
      grid-template-columns: auto 1fr;
    }
    .actions.single {
      grid-template-columns: 1fr;
    }
    .is-danger .confirm {
      color: var(--danger);
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(0.75rem) scale(0.98);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .backdrop,
      .dialog {
        animation: none;
      }
    }
  `,
})
export class Modal implements AfterViewInit, OnDestroy {
  readonly variant = input<ModalVariant>('success');
  readonly heading = input.required<string>();
  readonly confirmLabel = input('Aceptar');
  /** Vacío: sin botón de cancelar (modal informativo). */
  readonly cancelLabel = input('');
  readonly busy = input(false);
  readonly busyLabel = input('Enviando…');

  readonly confirmed = output<void>();
  /** Botón cancelar, tecla Esc o clic fuera del cuadro. */
  readonly cancelled = output<void>();

  protected readonly titleId = `modal-title-${++nextId}`;
  protected readonly bodyId = `modal-body-${nextId}`;

  private readonly dialog = viewChild.required<ElementRef<HTMLElement>>('dialog');
  private readonly confirmButton = viewChild.required<ElementRef<HTMLButtonElement>>('confirmButton');
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  ngAfterViewInit(): void {
    // Un formulario dentro del modal marca su primer campo con data-autofocus.
    const field = this.dialog().nativeElement.querySelector<HTMLElement>('[data-autofocus]');
    if (field) {
      field.focus();
      return;
    }
    const safe = this.variant() === 'danger' ? this.cancelButton() : undefined;
    (safe ?? this.confirmButton()).nativeElement.focus();
  }

  ngOnDestroy(): void {
    if (this.opener?.isConnected) {
      this.opener.focus();
    }
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancel();
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancel();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const items = Array.from(this.dialog().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      event.preventDefault();
      this.dialog().nativeElement.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !this.dialog().nativeElement.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private cancel(): void {
    if (!this.busy()) {
      this.cancelled.emit();
    }
  }
}
