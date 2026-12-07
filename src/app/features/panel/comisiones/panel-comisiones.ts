import { Component, computed, inject, signal } from '@angular/core';
import { PanelApi } from '../../../panel/panel-api.service';
import { CommissionReport, SellerCommission } from '../../../panel/panel.models';
import { addIsoDays, bogotaToday, parseRate, payWeekStart } from '../../../panel/panel-access';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { formatCop, formatIsoDate } from '../../../panel/panel-text';

const DEFAULT_RATE = '3';
const UNASSIGNED_KEY = 'sin-asignar';

/**
 * Comisión semanal de los vendedores: un porcentaje (3 % por defecto) del precio de venta de cada orden
 * entregada en la semana de pago, de sábado a viernes. Se paga el sábado siguiente.
 */
@Component({
  selector: 'app-panel-comisiones',
  styleUrl: './panel-comisiones.css',
  templateUrl: './panel-comisiones.html',
})
export class PanelComisiones {
  private readonly api = inject(PanelApi);

  protected readonly formatCop = formatCop;
  protected readonly formatIsoDate = formatIsoDate;
  protected readonly formatDelivery = formatDelivery;
  protected readonly formatRate = (rate: number) => rate.toLocaleString('es-CO');
  protected readonly UNASSIGNED_KEY = UNASSIGNED_KEY;
  private readonly currentWeek = payWeekStart(bogotaToday());

  protected readonly semana = signal(this.currentWeek);
  protected readonly porcentaje = signal(DEFAULT_RATE);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly rateError = signal('');
  protected readonly report = signal<CommissionReport | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly isCurrentWeek = computed(() => this.semana() === this.currentWeek);
  protected readonly weekEnd = computed(() => addIsoDays(this.semana(), 6));
  protected readonly rows = computed(() => {
    const report = this.report();
    if (!report) {
      return [];
    }
    return report.sinAsignar ? [...report.vendedores, report.sinAsignar] : report.vendedores;
  });

  constructor() {
    this.load();
  }

  protected previousWeek(): void {
    this.semana.update((start) => addIsoDays(start, -7));
    this.load();
  }

  protected nextWeek(): void {
    if (this.isCurrentWeek()) {
      return;
    }
    this.semana.update((start) => addIsoDays(start, 7));
    this.load();
  }

  protected thisWeek(): void {
    if (this.isCurrentWeek()) {
      return;
    }
    this.semana.set(this.currentWeek);
    this.load();
  }

  /** Cualquier día elegido muestra la semana de pago que lo contiene. */
  protected chooseDay(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return;
    }
    const start = payWeekStart(value);
    if (start === this.semana() || start > this.currentWeek) {
      return;
    }
    this.semana.set(start);
    this.load();
  }

  protected setRate(event: Event): void {
    this.porcentaje.set((event.target as HTMLInputElement).value);
  }

  protected applyRate(event?: Event): void {
    event?.preventDefault();
    this.load();
  }

  protected resetRate(): void {
    this.porcentaje.set(DEFAULT_RATE);
    this.load();
  }

  protected keyOf(row: SellerCommission): string {
    return row.vendedorId ?? UNASSIGNED_KEY;
  }

  protected isExpanded(row: SellerCommission): boolean {
    return this.expanded().has(this.keyOf(row));
  }

  protected toggle(row: SellerCommission): void {
    const key = this.keyOf(row);
    this.expanded.update((keys) => {
      const next = new Set(keys);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  load(): void {
    const rate = parseRate(this.porcentaje());
    if (rate === null) {
      this.rateError.set('Escribe un porcentaje mayor que 0 y máximo 100, con hasta dos decimales (por ejemplo 3 o 2,5).');
      return;
    }
    this.rateError.set('');
    const semana = this.semana();
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.commissionReport(semana, rate).subscribe({
      next: (report) => {
        if (semana !== this.semana()) {
          return;
        }
        this.report.set(report);
        this.expanded.set(new Set());
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (semana !== this.semana()) {
          return;
        }
        this.report.set(null);
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos calcular las comisiones. Inténtalo de nuevo.'));
        this.loading.set(false);
      },
    });
  }
}

/** «2026-12-01T15:00:00Z» → «mar. 1 dic., 10:00 a. m.» en hora de Bogotá. */
export function formatDelivery(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}
