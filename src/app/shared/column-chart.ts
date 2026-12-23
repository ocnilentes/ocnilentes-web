import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface ChartColumn {
  key: string;
  /** Texto corto bajo la columna. */
  label: string;
  /** Nombre completo, para el detalle y los lectores de pantalla. */
  title: string;
  /** Un valor por serie, de abajo hacia arriba. */
  values: number[];
}

export interface ChartSeries {
  name: string;
  color: string;
}

/** Marcas del eje: números redondos, máximo cuatro saltos, y la última cubre el valor mayor. */
export function axisTicks(max: number): number[] {
  const top = Math.max(1, max);
  let step = 1;
  for (let power = 1; top / step > 4; power *= 10) {
    step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => top / candidate <= 4) ?? step;
  }
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, index) => index * step);
}

/**
 * Gráfica de columnas, apiladas si hay varias series. El detalle sale al pasar el puntero o con el teclado.
 * Con `clickable`, cada columna con datos es un botón que emite su `key`.
 */
@Component({
  selector: 'app-column-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './column-chart.html',
  styleUrl: './column-chart.css',
})
export class ColumnChart {
  readonly columns = input.required<ChartColumn[]>();
  readonly series = input.required<ChartSeries[]>();
  /** Nombre accesible de la gráfica. */
  readonly label = input.required<string>();
  readonly clickable = input(false);
  /** Escribe el valor sobre cada columna en lugar de usar el eje. Solo con pocas columnas. */
  readonly showValues = input(false);
  readonly picked = output<string>();

  protected readonly ticks = computed(() => axisTicks(Math.max(0, ...this.columns().map((column) => total(column)))));
  protected readonly bars = computed(() => {
    const columns = this.columns();
    const top = this.ticks().at(-1)!;
    // Con muchas columnas (un mes) solo se rotula una de cada tres.
    const every = columns.length > 12 ? 3 : 1;
    return columns.map((column, index) => ({
      ...column,
      total: total(column),
      height: (total(column) / top) * 100,
      showLabel: index % every === 0,
      // En pantallas angostas doce rótulos se pisan: queda uno de cada dos.
      wideOnly: every === 1 && columns.length > 8 && index % 2 === 1,
      // El detalle se corre con la columna: a la izquierda en la primera, a la derecha en la última.
      shift: columns.length > 1 ? (index / (columns.length - 1)) * 100 : 50,
      segments: column.values
        .map((value, serie) => ({ value, color: this.series()[serie].color }))
        .filter((segment) => segment.value > 0)
        .reverse(),
      description: `${column.title}: ${this.describe(column)}`,
    }));
  });

  private describe(column: ChartColumn): string {
    const parts = this.series().map((serie, index) => `${serie.name} ${column.values[index]}`);
    return parts.length > 1 ? `${total(column)} en total, ${parts.join(', ')}` : `${total(column)}`;
  }
}

function total(column: ChartColumn): number {
  return column.values.reduce((sum, value) => sum + value, 0);
}
