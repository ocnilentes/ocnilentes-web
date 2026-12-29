import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Interruptor segmentado («No / Sí» del diseño de referencia, docs/diseño/ «Visitas»).
 * Botones con aria-pressed dentro de un grupo con nombre. No cambia el valor por sí mismo:
 * emite `picked` y el padre decide (p. ej. pedir confirmación antes).
 */
@Component({
  selector: 'app-segmented-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'group',
    '[attr.aria-label]': 'label()',
    '[class.is-locked]': 'disabled()',
  },
  template: `
    @for (option of options(); track option.value) {
      <button
        type="button"
        class="plain segment"
        [class.is-on]="option.value === value()"
        [attr.aria-pressed]="option.value === value()"
        [disabled]="disabled()"
        (click)="choose(option.value)"
      >
        {{ option.label }}
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 0.25rem;
      padding: 0.25rem;
      background: var(--field);
      border-radius: var(--radius-pill);
    }
    .segment {
      min-width: 5.5rem;
      min-height: 2.25rem;
      padding: 0.25rem 1rem;
      color: var(--muted);
      font-size: max(0.88rem, var(--text-min));
      font-weight: 700;
      background: transparent;
      border: 1px solid transparent;
      border-radius: var(--radius-pill);
    }
    .segment:not(:disabled):not(.is-on):hover {
      color: var(--action);
      background: var(--surface);
    }
    .segment.is-on {
      color: var(--action);
      background: var(--surface);
      border-color: var(--action);
      box-shadow: 0 2px 6px rgba(7, 22, 86, 0.08);
    }
    .segment:disabled {
      opacity: 1;
      cursor: default;
    }
    :host(.is-locked) .segment:not(.is-on) {
      opacity: 0.45;
    }
  `,
})
export class SegmentedToggle<T extends string = string> {
  readonly options = input.required<SegmentedOption<T>[]>();
  readonly value = input.required<T>();
  readonly label = input.required<string>();
  readonly disabled = input(false);

  readonly picked = output<T>();

  protected choose(value: T): void {
    if (!this.disabled() && value !== this.value()) {
      this.picked.emit(value);
    }
  }
}
