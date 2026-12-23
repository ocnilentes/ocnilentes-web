import { Component, computed, inject, signal } from '@angular/core';
import { comparisonLabel, dayLabel, isSunday, periodLabel, periodStart, rowLabel, shiftPeriod } from '../../../panel/attendance-report';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { bogotaToday } from '../../../panel/panel-access';
import { PanelApi } from '../../../panel/panel-api.service';
import { AttendancePeriod, AttendanceReport } from '../../../panel/panel.models';
import { ChartColumn, ChartSeries, ColumnChart } from '../../../shared/column-chart';
import { SegmentedOption, SegmentedToggle } from '../../../shared/segmented-toggle';
import { AttendanceDetail, hasData } from './attendance-detail';

/**
 * Pacientes que asistieron por día, semana (lunes a sábado), mes o año. Se calcula al abrirlo: si se corrige
 * una asistencia en Citas, el reporte la refleja.
 */
@Component({
  selector: 'app-panel-asistencia',
  imports: [SegmentedToggle, ColumnChart, AttendanceDetail],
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

  /** El detalle se despliega; en el día la lista ya sale abierta. */
  protected readonly tableOpen = signal(true);
  /** Con varias citas sin cerrar, la lista empieza cerrada para no ocupar la pantalla. */
  protected readonly pendingOpen = signal(false);

  protected readonly heading = computed(() => periodLabel(this.periodo(), this.fecha()));
  protected readonly isCurrent = computed(
    () => periodStart(this.periodo(), this.fecha()) === periodStart(this.periodo(), this.today),
  );
  /** Un domingo, el día siguiente es el lunes: todavía no se puede ver. */
  protected readonly canMoveNext = computed(() => shiftPeriod(this.periodo(), this.fecha(), 1) <= this.today);
  /** Los días sin citas (domingos, festivos, días que no han llegado) no se listan. */
  protected readonly rows = computed(() =>
    (this.report()?.renglones ?? []).filter((row) => hasData(row.totales)),
  );

  /** De las citas cerradas (asistió o no asistió), cuántas asistieron. */
  protected readonly rate = computed(() => {
    const totals = this.report()?.totales;
    const closed = totals ? totals.asistieron + totals.noAsistieron : 0;
    return totals && closed > 0 ? { percent: Math.round((totals.asistieron / closed) * 100), closed } : null;
  });
  protected readonly comparison = computed(() => {
    const report = this.report();
    return report?.anterior
      ? comparisonLabel(this.periodo(), report.totales.asistieron, report.anterior, report.hasta >= this.today)
      : '';
  });

  // Colores de marca comprobados para daltonismo. El azul oscuro es «todos los pacientes», sin consultorio.
  protected readonly officeSeries: ChartSeries[] = [
    { name: 'Consultorio A', color: 'var(--brand-blue)' },
    { name: 'Consultorio B', color: 'var(--brand-cyan)' },
  ];
  protected readonly hourSeries: ChartSeries[] = [{ name: 'Pacientes', color: 'var(--brand-deep)' }];
  protected readonly officeColumns = computed<ChartColumn[]>(() =>
    (this.report()?.renglones ?? [])
      .filter((row) => this.periodo() === 'ANIO' || !isSunday(row.desde) || hasData(row.totales))
      .map((row) => ({
        key: row.desde,
        label: this.shortLabel(row.desde),
        title: rowLabel(this.periodo(), row.desde),
        values: [row.totales.consultorioA, row.totales.consultorioB],
      })),
  );
  protected readonly hourColumns = computed<ChartColumn[]>(() =>
    (this.report()?.horas ?? []).map(({ hora, asistieron }) => ({
      key: String(hora),
      label: `${hora}h`,
      title: `De ${hora}:00 a ${hora}:59`,
      values: [asistieron],
    })),
  );
  protected readonly outcomes = computed(() => {
    const totals = this.report()?.totales;
    if (!totals) {
      return [];
    }
    const rows = [
      { name: 'Asistieron', value: totals.asistieron },
      { name: 'No asistieron', value: totals.noAsistieron },
      { name: 'Cancelaron', value: totals.cancelaron },
      { name: 'Sin cerrar', value: totals.sinCerrar },
    ];
    const sum = rows.reduce((total, row) => total + row.value, 0) || 1;
    const max = Math.max(1, ...rows.map((row) => row.value));
    return rows.map((row) => ({
      ...row,
      width: (row.value / max) * 100,
      share: `${Math.round((row.value / sum) * 100)} % de las citas`,
    }));
  });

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
      this.showStart(this.periodo(), next);
    }
  }

  protected showCurrent(): void {
    if (!this.isCurrent()) {
      this.show(this.periodo(), this.today);
    }
  }

  protected chooseDay(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value) || input.value > this.today) {
      input.value = this.fecha();
    } else if (input.value !== this.fecha()) {
      this.show(this.periodo(), input.value);
    }
  }

  /** Del año se pasa al mes; de la semana o el mes, al día. */
  protected openRow(desde: string): void {
    this.showStart(this.periodo() === 'ANIO' ? 'MES' : 'DIA', desde);
  }

  private shortLabel(desde: string): string {
    switch (this.periodo()) {
      case 'ANIO':
        return rowLabel('ANIO', desde).slice(0, 3);
      case 'SEMANA':
        return `${dayLabel(desde).slice(0, 3)} ${Number(desde.slice(8))}`;
      default:
        return String(Number(desde.slice(8)));
    }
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

  /** Abre un período por su primer día. Si es el actual, guarda hoy: al volver a «Día» se ve hoy, no el día 1. */
  private showStart(periodo: AttendancePeriod, desde: string): void {
    const current = periodStart(periodo, desde) === periodStart(periodo, this.today);
    this.show(periodo, current ? this.today : desde);
  }

  private show(periodo: AttendancePeriod, fecha: string): void {
    if (periodo !== this.periodo()) {
      this.tableOpen.set(periodo === 'DIA');
    }
    this.pendingOpen.set(false);
    this.periodo.set(periodo);
    this.fecha.set(fecha);
    this.load();
  }
}
