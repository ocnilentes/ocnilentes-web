import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Logo Ocnilentes: isotipo + logotipo en texto (Montserrat ExtraBold) + eslogan opcional.
 * El tamaño sale de `font-size` del contenedor. Ver docs/marca/MARCA.md.
 * TODO(pending): reemplazar isotipo.png por el SVG cuando lo entregue el diseñador.
 */
@Component({
  selector: 'app-brand-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'brand-logo',
    role: 'img',
    '[attr.aria-label]': 'slogan() ? "Ocnilentes. Precisión que inspira confianza" : "Ocnilentes"',
    '[class.is-dark]': "tone() === 'dark'",
  },
  template: `
    <img class="mark" src="brand/isotipo.png" alt="" width="136" height="96" />
    <span class="text" aria-hidden="true">
      <span class="word"><span class="ocni">Ocni</span><span class="lentes">lentes</span></span>
      @if (slogan()) {
        <span class="slogan">Precisión que inspira confianza</span>
      }
    </span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.4em;
      font-size: 1.6rem;
      line-height: 1;
    }
    .mark {
      width: auto;
      height: 1.15em;
    }
    .text {
      display: grid;
      justify-items: end;
    }
    .word {
      font-weight: 800;
      letter-spacing: -0.02em;
    }
    .ocni {
      color: var(--brand-navy);
    }
    .lentes {
      color: var(--brand-cyan);
    }
    .slogan {
      margin-top: 0.2em;
      font-size: 0.3em;
      font-weight: 600;
      color: var(--brand-navy);
      white-space: nowrap;
    }
    :host(.is-dark) .ocni,
    :host(.is-dark) .slogan {
      color: #fff;
    }
  `,
})
export class BrandLogo {
  readonly tone = input<'light' | 'dark'>('light');
  readonly slogan = input(false);
}
