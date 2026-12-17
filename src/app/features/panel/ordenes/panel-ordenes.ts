import { Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { LabOrder, OrderNotices, OrderStatus, Seller } from '../../../panel/panel.models';
import { PanelApi } from '../../../panel/panel-api.service';
import { demoOrders } from '../../../panel/demo-orders';
import {
  blankDraft,
  bogotaToday,
  cleanPhone,
  createOrderPayload,
  formatMiles,
  orderIssuesSummary,
  orderNumberSuggestion,
  orderSheetIssues,
  ordersForDay,
  type OrderField,
  type OrderFormValue,
  type OrderRowIssue,
  type OrderSheetRow,
  startedRow,
} from '../../../panel/panel-access';
import { apiErrorCode, apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import {
  ORDER_ABSENT_MESSAGE,
  formatCop,
  formatIsoDate,
  formatNoticeTime,
  orderStatusLabel,
} from '../../../panel/panel-text';
import { CreateOrderRequest } from '../../../panel/panel.models';
import { Modal } from '../../../shared/modal';
import { SegmentedOption, SegmentedToggle } from '../../../shared/segmented-toggle';
import { OpenDayRequest, OrdersOverview } from './orders-overview';

interface DraftRow extends OrderFormValue {
  key: string;
  /** Cómo se guarda al finalizar: Lista (se avisa al paciente) o Entregada (ya la recogió). */
  estado: OrderStatus;
}

@Component({
  selector: 'app-panel-ordenes',
  imports: [Modal, SegmentedToggle, OrdersOverview],
  styleUrl: './panel-ordenes.css',
  templateUrl: './panel-ordenes.html',
})
export class PanelOrdenes {
  private readonly api = inject(PanelApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly formatCop = formatCop;
  protected readonly formatIsoDate = formatIsoDate;
  protected readonly orderStatusLabel = orderStatusLabel;
  protected readonly today = bogotaToday();
  protected readonly ORDER_ABSENT_MESSAGE = ORDER_ABSENT_MESSAGE;
  protected readonly estadoOptions: SegmentedOption<OrderStatus>[] = [
    { value: 'LISTA', label: 'Lista' },
    { value: 'ENTREGADA', label: 'Entregada' },
  ];
  protected readonly loading = signal(true);
  protected readonly sending = signal(false);
  protected readonly example = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly modalError = signal('');
  protected readonly modal = signal<'closed' | 'confirm' | 'done' | 'deliver' | 'deliver-error' | 'remove-row'>(
    'closed',
  );
  /** Fila con datos que se va a quitar, esperando confirmación. */
  protected readonly removeTarget = signal<{ key: string; row: number; numero: string } | null>(null);
  protected readonly deliverTarget = signal<LabOrder | null>(null);
  /** Vendedores activos: al entregar se elige de quién es la comisión (su casilla). */
  protected readonly sellers = signal<Seller[]>([]);
  protected readonly deliverSlot = signal('');
  protected readonly savedLocally = signal(false);
  protected readonly notices = signal<OrderNotices>({ estado: 'DESCONOCIDO', en: null });
  /** Lo que el gestor lee al finalizar: si los WhatsApp salen ya o cuándo saldrán. */
  protected readonly noticesMessage = computed(() => noticesMessage(this.notices(), this.deliveredCount()));
  /** Cuántas del último «Finalizar» se guardaron ya entregadas. */
  protected readonly deliveredCount = signal(0);
  /** Números de las filas que se van a guardar entregadas: el diálogo de confirmación las nombra. */
  protected readonly pendingDelivered = signal<string[]>([]);
  /** Cuántas se van a guardar como Lista (las que sí reciben WhatsApp). */
  protected readonly pendingReady = signal(0);
  protected readonly fecha = signal(this.today);
  protected readonly query = signal('');
  /** Se incrementa al finalizar o entregar: el encabezado recarga los contadores de pendientes. */
  protected readonly overviewRefresh = signal(0);
  protected readonly saved = signal<LabOrder[]>([]);
  protected readonly drafts = signal<DraftRow[]>(initialDrafts());
  /** Filas que ya pasaron por «Finalizar»: desde ahí se marca lo que les falta mientras se corrige. */
  private readonly reviewed = signal<ReadonlySet<string>>(new Set());
  /** Fila cuyo número se está escribiendo: aún no se compara, «OC-1» puede ir camino a «OC-12». */
  private readonly typingNumber = signal<string | null>(null);
  private readonly emptySheet = signal(false);
  /** Filas con la fecha a medio escribir (`validity.badInput`). */
  private readonly partialDates = signal<ReadonlySet<string>>(new Set());
  /** Órdenes guardadas del día, sin el filtro de búsqueda: buscar no debe cambiar los números de fila. */
  private readonly dayOrders = computed(() => ordersForDay(this.saved(), this.fecha()));
  private readonly savedRowNumbers = computed(
    () => new Map(this.dayOrders().map((orden, index) => [orden.id, index + 1])),
  );
  private readonly sheetRows = computed<OrderSheetRow[]>(() => {
    const partial = this.partialDates();
    return this.drafts().map((row) => ({ ...row, fechaIncompleta: !row.fechaVenta && partial.has(row.key) }));
  });
  /** Números ya guardados hoy. Los de ejemplo y los que quedaron solo en este equipo no cuentan. */
  private readonly registeredNumbers = computed(() =>
    this.example()
      ? []
      : this.saved()
          .filter((orden) => !orden.id.startsWith('local-'))
          .map((orden) => orden.numeroOrden),
  );
  /** Repetidas: se avisan apenas se sale del campo. Lo que falta: solo después de «Finalizar». */
  protected readonly issues = computed<OrderRowIssue[]>(() => {
    const reviewed = this.reviewed();
    const typing = this.typingNumber();
    const rows = this.sheetRows().map((row) =>
      row.key === typing && !reviewed.has(row.key) ? { ...row, numeroOrden: '' } : row,
    );
    return this.check(rows).filter((issue) => issue.duplicate !== null || reviewed.has(issue.key));
  });
  /**
   * Número de orden con otro separador que el resto («OC.0114» cuando las demás son «OC-…»). Solo se
   * sugiere: puede haber números válidos con otro formato.
   */
  private readonly numberSuggestions = computed(() => {
    const typing = this.typingNumber();
    const rows = this.drafts();
    const saved = this.dayOrders().map((orden) => orden.numeroOrden);
    const suggestions = new Map<string, string>();
    for (const row of rows) {
      if (row.key === typing || !row.numeroOrden.trim()) {
        continue;
      }
      const others = [...saved, ...rows.filter((other) => other.key !== row.key).map((other) => other.numeroOrden)];
      const suggestion = orderNumberSuggestion(row.numeroOrden, others);
      if (suggestion) {
        suggestions.set(row.key, suggestion);
      }
    }
    return suggestions;
  });
  /** «Finalizar» se ve gris mientras sea false, pero se puede pulsar: el clic explica qué falta. */
  protected readonly canFinish = computed(() => {
    const rows = this.sheetRows();
    return rows.some(startedRow) && this.check(rows).length === 0;
  });
  /** Aviso junto a «Finalizar». */
  protected readonly sheetError = computed(() =>
    this.emptySheet() ? 'Agrega al menos una orden del día.' : orderIssuesSummary(this.issues()),
  );
  private pending: { payload: CreateOrderRequest; estado: OrderStatus }[] = [];

  protected readonly isToday = computed(() => this.fecha() === this.today);
  protected readonly visibleOrders = computed(() => ordersForDay(this.saved(), this.fecha(), this.query()));

  constructor() {
    this.load();
    this.loadSellers();
  }

  protected showToday(): void {
    if (this.fecha() === this.today) {
      return;
    }
    this.fecha.set(this.today);
    this.load();
  }

  protected chooseDate(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return;
    }
    if (value === this.fecha()) {
      return;
    }
    this.fecha.set(value);
    this.load();
  }

  /** Desde la búsqueda global: abre el día de llegada de la orden filtrado por su número. */
  protected openDay(request: OpenDayRequest): void {
    this.query.set(request.numeroOrden);
    if (request.fecha !== this.fecha()) {
      this.fecha.set(request.fecha);
      this.load();
    }
  }

  protected setQuery(value: string): void {
    this.query.set(value);
  }

  protected addRow(): void {
    this.drafts.update((rows) => [...rows, emptyDraft()]);
    afterNextRender(
      () => {
        const inputs = this.host.nativeElement.querySelectorAll<HTMLInputElement>('tr.draft input[aria-label="Orden"]');
        inputs[inputs.length - 1]?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Como en Excel: al escribir en la última fila aparece otra vacía debajo. */
  protected updateDraft(key: string, field: keyof OrderFormValue, value: string): void {
    this.emptySheet.set(false);
    this.drafts.update((rows) => withTrailingBlank(rows.map((row) => (row.key === key ? { ...row, [field]: value } : row))));
  }

  /** Lista o Entregada. Cambiarlo no cuenta como empezar la fila: la fila vacía sigue vacía. */
  protected updateDraftEstado(key: string, estado: OrderStatus): void {
    this.drafts.update((rows) => rows.map((row) => (row.key === key ? { ...row, estado } : row)));
  }

  /** Numeración continua: las filas nuevas siguen a las órdenes ya guardadas del día. */
  protected savedRowNumber(id: string): number | undefined {
    return this.savedRowNumbers().get(id);
  }

  protected draftRowNumber(index: number): number {
    return this.dayOrders().length + index + 1;
  }

  protected rowHasIssue(key: string): boolean {
    return this.issues().some((issue) => issue.key === key);
  }

  /** Una fecha incompleta no dispara `input`: se revisa al teclear y al salir del campo. */
  protected checkDate(key: string, event: Event): void {
    const incomplete = (event.target as HTMLInputElement).validity.badInput;
    if (incomplete === this.partialDates().has(key)) {
      return;
    }
    this.partialDates.update((keys) => {
      const next = new Set(keys);
      if (incomplete) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
    if (incomplete) {
      this.emptySheet.set(false);
    }
  }

  private check(rows: OrderSheetRow[]): OrderRowIssue[] {
    return orderSheetIssues(rows, {
      today: this.today,
      registered: this.registeredNumbers(),
      firstRow: this.draftRowNumber(0),
      activeSlots: this.sellers().map((seller) => seller.casilla),
    });
  }

  protected startNumber(key: string): void {
    this.typingNumber.set(key);
  }

  protected endNumber(): void {
    this.typingNumber.set(null);
  }

  protected hasIssue(key: string, field: OrderField): boolean {
    const issue = this.issues().find((item) => item.key === key);
    if (!issue?.fields.includes(field)) {
      return false;
    }
    // Sin «Finalizar» de por medio solo se marca el número repetido, no lo que falta por llenar.
    return this.reviewed().has(key) || field === 'numeroOrden';
  }

  protected duplicateMessage(key: string): string {
    switch (this.issues().find((item) => item.key === key)?.duplicate) {
      case 'HOJA':
        return 'Ya la escribiste';
      case 'REGISTRADA':
        return 'Ya está registrada';
      default:
        return '';
    }
  }

  /** La sugerencia solo se muestra si el número no tiene ya un error (p. ej. repetido). */
  protected numberSuggestion(key: string): string | null {
    return this.duplicateMessage(key) ? null : (this.numberSuggestions().get(key) ?? null);
  }

  protected applyNumberSuggestion(key: string, value: string): void {
    this.updateDraft(key, 'numeroOrden', value);
  }

  /** Al salir del teléfono se quitan espacios y signos: un número pegado dos veces queda a la vista. */
  protected tidyPhone(key: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const clean = cleanPhone(input.value);
    if (clean === input.value) {
      return;
    }
    input.value = clean;
    this.updateDraft(key, 'telefono', clean);
  }

  /** La última fila vacía es donde se sigue escribiendo: esa no se quita. */
  protected canRemove(row: DraftRow, index: number): boolean {
    return !(blankDraft(row) && !this.partialDates().has(row.key) && index === this.drafts().length - 1);
  }

  /** Una fila vacía se quita sin preguntar; una con datos pide confirmación. */
  protected askToRemove(row: DraftRow, index: number): void {
    if (blankDraft(row) && !this.partialDates().has(row.key)) {
      this.removeRow(row.key);
      return;
    }
    this.removeTarget.set({ key: row.key, row: this.draftRowNumber(index), numero: row.numeroOrden.trim() });
    this.modal.set('remove-row');
  }

  protected confirmRemove(): void {
    const target = this.removeTarget();
    this.removeTarget.set(null);
    this.modal.set('closed');
    if (target) {
      this.removeRow(target.key);
    }
  }

  protected cancelRemove(): void {
    this.removeTarget.set(null);
    this.modal.set('closed');
  }

  private removeRow(key: string): void {
    const index = this.drafts().findIndex((row) => row.key === key);
    if (index < 0) {
      return;
    }
    this.drafts.update((rows) => withTrailingBlank(rows.filter((row) => row.key !== key)));
    for (const keys of [this.reviewed, this.partialDates]) {
      if (keys().has(key)) {
        keys.update((current) => new Set([...current].filter((item) => item !== key)));
      }
    }
    // El foco sigue en la hoja: en la fila que quedó en ese lugar.
    afterNextRender(
      () => {
        const inputs = this.host.nativeElement.querySelectorAll<HTMLInputElement>('tr.draft input[aria-label="Orden"]');
        inputs[Math.min(index, inputs.length - 1)]?.focus();
      },
      { injector: this.injector },
    );
  }

  protected updateMoney(key: string, field: 'precio', event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
      return;
    }
    const caret = input.selectionStart ?? input.value.length;
    const digitsBefore = input.value.slice(0, caret).replace(/\D/g, '').length;
    const formatted = formatMiles(input.value);
    input.value = formatted;
    this.updateDraft(key, field, formatted);
    const nextCaret = caretAfterDigits(formatted, digitsBefore);
    input.setSelectionRange(nextCaret, nextCaret);
  }

  protected inputValue(event: Event): string {
    const target = event.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      return target.value;
    }
    return '';
  }

  /** Solo LISTA → ENTREGADA, con confirmación. ENTREGADA no se revierte desde la interfaz. */
  protected requestEstado(orden: LabOrder, value: OrderStatus): void {
    if (orden.estado !== 'LISTA' || value !== 'ENTREGADA') {
      return;
    }
    this.deliverTarget.set(orden);
    this.deliverSlot.set(sellerSlotFor(this.sellers(), orden.casilla));
    this.modalError.set('');
    this.modal.set('deliver');
  }

  protected chooseDeliverSlot(event: Event): void {
    this.deliverSlot.set((event.target as HTMLSelectElement).value);
    this.modalError.set('');
  }

  protected cancelDeliver(): void {
    if (this.sending()) {
      return;
    }
    this.deliverTarget.set(null);
    this.modal.set('closed');
  }

  protected confirmDeliver(): void {
    const orden = this.deliverTarget();
    if (!orden || this.sending()) {
      return;
    }
    const estado: OrderStatus = 'ENTREGADA';
    const casilla = this.deliverSlot();
    if (this.sellers().length > 0 && !casilla) {
      this.modalError.set('Elige el vendedor que hizo la venta.');
      this.modal.set('deliver');
      return;
    }
    this.sending.set(true);
    // La casilla va con la entrega: el servidor la fija y con ella el vendedor que gana la comisión.
    this.api.updateOrder(orden.id, casilla ? { estado, casilla } : { estado }).subscribe({
      next: (updated) => {
        this.sending.set(false);
        this.saved.update((orders) => orders.map((order) => (order.id === updated.id ? updated : order)));
        this.overviewRefresh.update((value) => value + 1);
        this.deliverTarget.set(null);
        this.modal.set('closed');
      },
      error: (error: unknown) => {
        this.sending.set(false);
        if (serverUnavailable(error)) {
          this.applyEstado(orden.id, estado);
          this.errorMessage.set('Sin conexión, el estado quedó solo en este equipo.');
          this.deliverTarget.set(null);
          this.modal.set('closed');
          return;
        }
        this.modalError.set(apiErrorMessage(error, 'No pudimos marcar la orden como entregada.'));
        // Si el problema es el vendedor, se queda en el diálogo para elegir otro.
        const code = apiErrorCode(error);
        this.modal.set(code === 'SLOT_REQUIRED' || code === 'UNKNOWN_SLOT' ? 'deliver' : 'deliver-error');
      },
    });
  }

  protected askToFinish(): void {
    const filled = this.sheetRows().filter(startedRow);
    if (filled.length === 0) {
      this.emptySheet.set(true);
      return;
    }
    this.reviewed.set(new Set(filled.map((row) => row.key)));
    if (this.issues().length > 0) {
      this.focusFirstIssue();
      return;
    }
    const payloads: { payload: CreateOrderRequest; estado: OrderStatus }[] = [];
    for (const row of filled) {
      const result = createOrderPayload(row);
      if ('error' in result) {
        this.errorMessage.set(result.error);
        return;
      }
      payloads.push({ payload: result.payload, estado: row.estado ?? 'LISTA' });
    }
    this.pending = payloads;
    this.pendingDelivered.set(
      payloads.filter((item) => item.estado === 'ENTREGADA').map((item) => item.payload.numeroOrden),
    );
    this.pendingReady.set(payloads.length - this.pendingDelivered().length);
    this.errorMessage.set('');
    this.modalError.set('');
    this.savedLocally.set(false);
    this.modal.set('confirm');
  }

  private focusFirstIssue(): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLInputElement>('tr.draft input[aria-invalid="true"]')?.focus(),
      { injector: this.injector },
    );
  }

  protected keepEditing(): void {
    if (this.sending()) {
      return;
    }
    this.modal.set('closed');
  }

  protected confirmFinish(): void {
    this.sending.set(true);
    this.modalError.set('');
    this.api.arriveOrders(this.pending.map((item) => item.payload)).subscribe({
      next: (result) => {
        this.sending.set(false);
        this.notices.set(result.avisos);
        this.deliveredCount.set(result.entregadas);
        this.drafts.set(initialDrafts());
        this.modal.set('done');
        this.load();
        this.overviewRefresh.update((value) => value + 1);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        if (serverUnavailable(error)) {
          this.keepLocalArrivals(this.pending);
          this.drafts.set(initialDrafts());
          this.savedLocally.set(true);
          this.modal.set('done');
          return;
        }
        this.modalError.set(
          apiErrorMessage(error, 'No pudimos avisar que las órdenes ya están en el local. Siguen editables.'),
        );
      },
    });
  }

  private applyEstado(id: string, estado: OrderStatus): void {
    this.saved.update((orders) => orders.map((order) => (order.id === id ? { ...order, estado } : order)));
  }

  private keepLocalArrivals(items: { payload: CreateOrderRequest; estado: OrderStatus }[]): void {
    const arrived: LabOrder[] = items.map(({ payload, estado }) => ({
      id: `local-${crypto.randomUUID()}`,
      numeroOrden: payload.numeroOrden,
      laboratorio: payload.laboratorio,
      fechaVenta: payload.fechaVenta,
      fechaLlegada: this.today,
      nombrePaciente: payload.nombrePaciente,
      telefono: payload.telefono,
      tipoLente: payload.tipoLente,
      costo: payload.costo,
      precio: payload.precio,
      utilidad: null,
      casilla: payload.casilla,
      estado,
    }));
    this.saved.update((orders) => [...arrived, ...orders]);
  }

  /** Sin vendedores (sin conexión o sin permiso) se entrega sin elegir: el servidor valida la casilla. */
  private loadSellers(): void {
    this.api.sellers().subscribe({
      next: (sellers) => this.sellers.set(sellers.filter((seller) => seller.activo)),
      error: () => this.sellers.set([]),
    });
  }

  protected closeDone(): void {
    this.modal.set('closed');
  }

  /** Agendify entrega las órdenes por fecha de llegada: se pide solo el día que se está viendo. */
  private load(): void {
    const fecha = this.fecha();
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.orders({ from: fecha }).subscribe({
      next: (ordenes) => {
        if (fecha !== this.fecha()) {
          return;
        }
        this.saved.set(ordenes);
        this.example.set(false);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (fecha !== this.fecha()) {
          return;
        }
        if (serverUnavailable(error)) {
          // En modo de ejemplo se conservan los cambios hechos en este equipo.
          if (!this.example()) {
            this.saved.set(demoOrders(this.today));
          }
          this.example.set(true);
        } else {
          this.saved.set([]);
          this.example.set(false);
          this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar las órdenes. Inténtalo de nuevo.'));
        }
        this.loading.set(false);
      },
    });
  }
}

/** Casilla del vendedor activo que coincide con la de la orden (sin distinguir mayúsculas), o ''. */
export function sellerSlotFor(sellers: Seller[], casilla: string): string {
  const wanted = casilla.trim().toLocaleLowerCase('es-CO');
  if (!wanted) {
    return '';
  }
  return sellers.find((seller) => seller.casilla.trim().toLocaleLowerCase('es-CO') === wanted)?.casilla ?? '';
}

function noticesMessage(notices: OrderNotices, entregadas: number): string {
  if (notices.estado === 'NINGUNO') {
    return 'Se guardaron como entregadas. No se envió ningún WhatsApp.';
  }
  const message = listasMessage(notices);
  if (entregadas <= 0) {
    return message;
  }
  return `${message} ${entregadas === 1 ? 'La entregada no recibe aviso.' : `Las ${entregadas} entregadas no reciben aviso.`}`;
}

function listasMessage(notices: OrderNotices): string {
  switch (notices.estado) {
    case 'ENVIANDO':
      return 'Los pacientes ya están recibiendo el aviso por WhatsApp.';
    case 'PROGRAMADOS':
      return notices.en
        ? `Los avisos no se envían los domingos, los festivos ni después de las 5:00 p. m. Los pacientes recibirán el WhatsApp ${formatNoticeTime(notices.en)}.`
        : 'Los pacientes recibirán el WhatsApp en el siguiente horario de envío.';
    case 'APAGADOS':
      return 'Los avisos por WhatsApp están apagados: los pacientes no recibirán mensaje.';
    default:
      return 'Los pacientes reciben el aviso por WhatsApp de lunes a sábado entre las 8:00 a. m. y las 5:00 p. m., sin contar festivos.';
  }
}

function caretAfterDigits(value: string, digitsBefore: number): number {
  if (digitsBefore <= 0) {
    return 0;
  }
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/\d/.test(value[index] ?? '')) {
      seen += 1;
    }
    if (seen === digitsBefore) {
      return index + 1;
    }
  }
  return value.length;
}


const INITIAL_DRAFT_ROWS = 2;

function initialDrafts(): DraftRow[] {
  return Array.from({ length: INITIAL_DRAFT_ROWS }, emptyDraft);
}

function withTrailingBlank(rows: DraftRow[]): DraftRow[] {
  const last = rows[rows.length - 1];
  return last && blankDraft(last) ? rows : [...rows, emptyDraft()];
}

function emptyDraft(): DraftRow {
  return {
    key: crypto.randomUUID(),
    numeroOrden: '',
    laboratorio: '',
    fechaVenta: '',
    nombrePaciente: '',
    telefono: '',
    tipoLente: '',
    precio: '',
    casilla: '',
    estado: 'LISTA',
  };
}
