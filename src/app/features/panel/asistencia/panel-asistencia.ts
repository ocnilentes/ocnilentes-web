import { Component, computed, inject, signal } from '@angular/core';
import { dayLabel, monthLabel, periodLabel, periodStart, shiftPeriod } from '../../../panel/attendance-report';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { bogotaToday } from '../../../panel/panel-access';
import { PanelApi } from '../../../panel/panel-api.service';
import { AttendancePeriod, AttendanceReport } from '../../../panel/panel.models';
import { SegmentedOption, SegmentedToggle } from '../../../shared/segmented-toggle';

/**
 * Pacientes que asistieron por día, semana (lunes a sábado), mes o año. Se calcula al abrirlo: si se corrige
 * una asistencia en Citas, el reporte la refleja.
 */
@Component({
  selector: 'app-panel-asistencia',
  imports: [SegmentedToggle],
  templateUrl: './panel-asistencia.html',
  // Mismos totales y encabezado que Comisiones.
  styleUrls: ['../comisiones/panel-comisiones.css', './panel-asistencia.css'],
})
export class PanelAsistencia {
  private readonly api = inject(PanelApi);

  protected readonly today = bogotaToday();
  protected readonly periods: SegmentedOption<AttendancePeriod>[] = [
    { value: 'DIA', label: 'Día' },
    { value: 'SEMANA', label: 'Semana' },
    { value: 'MES', label: 'Mes' },
    { value: 'ANIO', label: 'Año' },
  ];
  protected readonly periodo = signal<AttendancePeriod>('DIA');
  /** Cualquier día dentro del período que se muestra. */
  protected readonly fecha = signal(this.today);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly report = signal<AttendanceReport | null>(null);

  protected readonly heading = computed(() => periodLabel(this.periodo(), this.fecha()));
  protected readonly isCurrent = computed(
    () => periodStart(this.periodo(), this.fecha()) === periodStart(this.periodo(), this.today),
  );
  /** Los días sin citas (domingos, festivos, días que no han llegado) no se listan. */
  protected readonly rows = computed(() =>
    (this.report()?.renglones ?? []).filter((row) => row.totales.asistieron > 0 || row.totales.sinCerrar > 0),
  );

  private request = 0;

  constructor() {
    this.load();
  }

  protected choosePeriod(periodo: AttendancePeriod): void {
    this.show(periodo, this.fecha());
  }

  protected move(step: 1 | -1): void {
    const next = shiftPeriod(this.periodo(), this.fecha(), step);
    if (next <= this.today) {
      this.show(this.periodo(), next);
    }
  }

  protected showCurrent(): void {
    if (!this.isCurrent()) {
      this.show(this.periodo(), this.today);
    }
  }

  protected chooseDay(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value <= this.today && value !== this.fecha()) {
      this.show(this.periodo(), value);
    }
  }

  /** Del año se pasa al mes; de la semana o el mes, al día. */
  protected openRow(desde: string): void {
    this.show(this.periodo() === 'ANIO' ? 'MES' : 'DIA', desde);
  }

  protected rowLabel(desde: string): string {
    return this.periodo() === 'ANIO' ? monthLabel(desde) : dayLabel(desde);
  }

  protected load(): void {
    const request = ++this.request;
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.attendanceReport(this.periodo(), this.fecha()).subscribe({
      next: (report) => {
        if (request === this.request) {
          this.report.set(report);
          this.loading.set(false);
        }
      },
      error: (error: unknown) => {
        if (request === this.request) {
          this.report.set(null);
          this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar el reporte. Inténtalo de nuevo.'));
          this.loading.set(false);
        }
      },
    });
  }

  private show(periodo: AttendancePeriod, fecha: string): void {
    // Dentro del período actual se guarda el día de hoy: al volver a «Día» se ve hoy, no el día 1.
    const current = periodStart(periodo, fecha) === periodStart(periodo, this.today);
    this.periodo.set(periodo);
    this.fecha.set(current ? this.today : fecha);
    this.load();
  }
}
