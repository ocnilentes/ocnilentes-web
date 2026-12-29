import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { rowLabel } from '../../../panel/attendance-report';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { PanelApi } from '../../../panel/panel-api.service';
import { AttendancePeriod, AttendanceReport, AttendanceTotals } from '../../../panel/panel.models';

export function hasData(totals: AttendanceTotals): boolean {
  return totals.asistieron + totals.noAsistieron + totals.cancelaron + totals.sinCerrar > 0;
}

/**
 * Detalle en acordeón: cada mes se despliega en sus días y cada día en sus pacientes. Los niveles de adentro
 * son este mismo componente y piden sus datos al abrirse.
 */
@Component({
  selector: 'app-attendance-detail',
  templateUrl: './attendance-detail.html',
  styleUrls: ['../comisiones/panel-comisiones.css', './panel-asistencia.css'],
})
export class AttendanceDetail implements OnInit {
  private readonly api = inject(PanelApi);

  readonly periodo = input.required<AttendancePeriod>();
  readonly fecha = input.required<string>();
  /** El primer nivel recibe el reporte ya cargado. */
  readonly initial = input<AttendanceReport | null>(null);

  protected readonly loaded = signal<AttendanceReport | null>(null);
  protected readonly errorMessage = signal('');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  protected readonly report = computed(() => this.initial() ?? this.loaded());
  protected readonly nested = computed(() => !this.initial());
  protected readonly childPeriod = computed<AttendancePeriod>(() => (this.periodo() === 'ANIO' ? 'MES' : 'DIA'));
  protected readonly rows = computed(() => (this.report()?.renglones ?? []).filter((row) => hasData(row.totales)));

  ngOnInit(): void {
    if (!this.initial()) {
      this.load();
    }
  }

  protected load(): void {
    this.errorMessage.set('');
    this.api.attendanceReport(this.periodo(), this.fecha()).subscribe({
      next: (report) => this.loaded.set(report),
      error: (error: unknown) =>
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar el detalle. Inténtalo de nuevo.')),
    });
  }

  protected toggle(desde: string): void {
    this.expanded.update((keys) => {
      const next = new Set(keys);
      if (!next.delete(desde)) {
        next.add(desde);
      }
      return next;
    });
  }

  protected label(desde: string): string {
    // Adentro de un mes basta «Lunes 2»: el mes ya está en la fila de arriba.
    const label = rowLabel(this.periodo(), desde);
    return this.nested() ? label.split(' ').slice(0, 2).join(' ') : label;
  }
}
