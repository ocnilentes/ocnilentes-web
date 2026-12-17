import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { LabOrder, OrdersSummary } from '../../../panel/panel.models';
import { PanelApi } from '../../../panel/panel-api.service';
import { addIsoDays, bogotaToday } from '../../../panel/panel-access';
import { apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { formatIsoDate } from '../../../panel/panel-text';

/** Lo que muestra el panel de resultados debajo del encabezado. */
type Mode = 'cerrado' | 'pendientes' | 'vencidas' | 'busqueda';

/** El servidor devuelve como máximo 50: si llegan 50 puede haber más. */
export const SEARCH_LIMIT = 50;
export const SEARCH_MIN_LENGTH = 3;
const SEARCH_DEBOUNCE_MS = 300;

export interface OpenDayRequest {
  fecha: string;
  numeroOrden: string;
}

/**
 * Encabezado de «Órdenes»: cuántas esperan que el paciente las recoja y búsqueda en todas las
 * órdenes, sin importar el día. Desde un resultado se abre su día para marcarla como entregada.
 */
@Component({
  selector: 'app-orders-overview',
  styleUrl: './orders-overview.css',
  templateUrl: './orders-overview.html',
})
export class OrdersOverview {
  private readonly api = inject(PanelApi);

  /** El padre lo incrementa al finalizar la hoja o al entregar una orden: se recargan los contadores. */
  readonly refresh = input(0);
  readonly openDay = output<OpenDayRequest>();

  protected readonly formatIsoDate = formatIsoDate;
  protected readonly today = bogotaToday();
  protected readonly SEARCH_LIMIT = SEARCH_LIMIT;

  protected readonly summary = signal<OrdersSummary | null>(null);
  /** Sin servidor no hay contadores: la pantalla ya está en modo de ejemplo. */
  protected readonly unavailable = signal(false);
  protected readonly summaryError = signal('');

  protected readonly mode = signal<Mode>('cerrado');
  protected readonly results = signal<LabOrder[]>([]);
  protected readonly loadingResults = signal(false);
  protected readonly resultsError = signal('');
  /** Lo que se está escribiendo y lo último que se buscó. */
  protected readonly term = signal('');
  protected readonly searchedTerm = signal('');
  /** Cuántas devolvió el servidor, antes del filtro de «N días o más». */
  private readonly received = signal(0);

  protected readonly overdueLimit = computed(() => {
    const summary = this.summary();
    return summary ? addIsoDays(this.today, -summary.diasVencida) : null;
  });
  protected readonly visibleResults = computed(() => {
    const limit = this.overdueLimit();
    const results = this.results();
    return this.mode() === 'vencidas' && limit ? results.filter((orden) => orden.fechaLlegada <= limit) : results;
  });
  protected readonly termTooShort = computed(() => {
    const length = searchLength(this.term());
    return length > 0 && length < SEARCH_MIN_LENGTH;
  });
  protected readonly maybeMore = computed(() => this.received() >= SEARCH_LIMIT);
  protected readonly heading = computed(() => {
    switch (this.mode()) {
      case 'pendientes':
        return 'Pendientes por entregar, la más antigua primero';
      case 'vencidas':
        return `${this.summary()?.diasVencida ?? ''} días o más sin recoger`;
      case 'busqueda':
        return `Resultados para «${this.searchedTerm()}»`;
      default:
        return '';
    }
  });
  protected readonly emptyMessage = computed(() => {
    switch (this.mode()) {
      case 'busqueda':
        return `No encontramos órdenes con «${this.searchedTerm()}»`;
      case 'vencidas':
        return 'Ninguna orden lleva tanto tiempo sin recoger.';
      default:
        return 'No hay órdenes pendientes por entregar.';
    }
  });
  protected readonly limitMessage = computed(() =>
    this.mode() === 'busqueda'
      ? `Mostrando las ${SEARCH_LIMIT} más recientes; escribe algo más específico.`
      : `Mostrando las ${SEARCH_LIMIT} más antiguas.`,
  );

  private debounce: ReturnType<typeof setTimeout> | null = null;
  private resultsRequest: Subscription | null = null;
  private summaryRequest: Subscription | null = null;

  constructor() {
    effect(() => {
      this.refresh();
      untracked(() => this.reload());
    });
    inject(DestroyRef).onDestroy(() => {
      this.clearDebounce();
      this.resultsRequest?.unsubscribe();
      this.summaryRequest?.unsubscribe();
    });
  }

  protected toggle(mode: 'pendientes' | 'vencidas'): void {
    if (this.mode() === mode) {
      this.close();
      return;
    }
    this.mode.set(mode);
    this.loadPending();
  }

  protected close(): void {
    this.clearDebounce();
    this.resultsRequest?.unsubscribe();
    this.mode.set('cerrado');
    this.results.set([]);
    this.received.set(0);
    this.loadingResults.set(false);
    this.resultsError.set('');
  }

  protected onSearch(event: Event): void {
    const value = event.target instanceof HTMLInputElement ? event.target.value : '';
    this.term.set(value);
    this.clearDebounce();
    if (searchLength(value) < SEARCH_MIN_LENGTH) {
      if (this.mode() === 'busqueda') {
        this.close();
      }
      return;
    }
    this.debounce = setTimeout(() => {
      this.debounce = null;
      this.search(value.trim());
    }, SEARCH_DEBOUNCE_MS);
  }

  protected show(orden: LabOrder): void {
    this.openDay.emit({ fecha: orden.fechaLlegada, numeroOrden: orden.numeroOrden });
    // La orden queda a la vista en su día: el panel de resultados ya no hace falta.
    this.close();
  }

  protected daysWaiting(orden: LabOrder): string {
    if (orden.estado !== 'LISTA') {
      return '—';
    }
    const days = daysBetween(orden.fechaLlegada, this.today);
    if (days <= 0) {
      return 'Hoy';
    }
    return days === 1 ? '1 día' : `${days} días`;
  }

  protected isOverdue(orden: LabOrder): boolean {
    const limit = this.overdueLimit();
    return orden.estado === 'LISTA' && !!limit && orden.fechaLlegada <= limit;
  }

  protected shortDate(iso: string | null): string {
    if (!iso) {
      return '—';
    }
    const [year, month, day] = iso.split('-').map(Number);
    if (!year || !month || !day) {
      return iso;
    }
    const monthText = new Intl.DateTimeFormat('es-CO', { month: 'short' })
      .format(new Date(year, month - 1, day))
      .replace('.', '');
    const sameYear = iso.slice(0, 4) === this.today.slice(0, 4);
    return sameYear ? `${day} de ${monthText}` : `${day} de ${monthText} de ${year}`;
  }

  /** Contadores y, si está abierta, la lista de pendientes (una orden pudo entregarse). */
  private reload(): void {
    this.loadSummary();
    const mode = this.mode();
    if (mode === 'pendientes' || mode === 'vencidas') {
      this.loadPending();
    }
  }

  private loadSummary(): void {
    this.summaryRequest?.unsubscribe();
    this.summaryRequest = this.api.ordersSummary().subscribe({
      next: (summary) => {
        this.summary.set(summary);
        this.unavailable.set(false);
        this.summaryError.set('');
      },
      error: (error: unknown) => {
        this.summary.set(null);
        if (serverUnavailable(error)) {
          this.unavailable.set(true);
          this.summaryError.set('');
          return;
        }
        this.summaryError.set(apiErrorMessage(error, 'No pudimos contar las órdenes pendientes.'));
      },
    });
  }

  private loadPending(): void {
    this.clearDebounce();
    this.fetch({ estado: 'LISTA', orden: 'ANTIGUAS' }, 'No pudimos traer las órdenes pendientes.');
  }

  private search(q: string): void {
    this.mode.set('busqueda');
    this.searchedTerm.set(q);
    this.fetch({ q, orden: 'RECIENTES' }, 'No pudimos buscar las órdenes.');
  }

  private fetch(search: Parameters<PanelApi['searchOrders']>[0], fallback: string): void {
    this.resultsRequest?.unsubscribe();
    this.loadingResults.set(true);
    this.resultsError.set('');
    this.resultsRequest = this.api.searchOrders(search).subscribe({
      next: (ordenes) => {
        this.results.set(ordenes);
        this.received.set(ordenes.length);
        this.loadingResults.set(false);
      },
      error: (error: unknown) => {
        this.results.set([]);
        this.received.set(0);
        this.loadingResults.set(false);
        this.resultsError.set(apiErrorMessage(error, fallback));
      },
    });
  }

  private clearDebounce(): void {
    if (this.debounce !== null) {
      clearTimeout(this.debounce);
      this.debounce = null;
    }
  }
}

/** Letras y números, como cuenta el servidor (sin espacios, guiones ni signos). */
export function searchLength(value: string): number {
  return value.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').length;
}

function daysBetween(from: string, to: string): number {
  const toUtc = (iso: string) => {
    const [year, month, day] = iso.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}
