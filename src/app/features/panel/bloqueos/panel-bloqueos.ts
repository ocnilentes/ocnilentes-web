import { Component, computed, inject, signal } from '@angular/core';
import { apiErrorCode, apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { addIsoDays, bogotaToday, canEditBlocks } from '../../../panel/panel-access';
import { PanelApi } from '../../../panel/panel-api.service';
import { formatIsoDate } from '../../../panel/panel-text';
import { blockConflictsFromError } from '../../../panel/panel-wire';
import { BlockConflict, ScheduleBlock } from '../../../panel/panel.models';
import {
  BlockErrors,
  BlockField,
  BlockFormValue,
  MAX_REASON,
  blockOfficeLabel,
  blockScheduleLabel,
  blockTimeOptions,
  newBlockRequest,
} from '../../../panel/schedule-blocks';
import { SessionStore } from '../../../panel/session.store';
import { Modal } from '../../../shared/modal';

/** Días que se listan desde la fecha elegida. */
const LIST_DAYS = 60;

const EMPTY_FORM = (today: string): BlockFormValue => ({
  fecha: today,
  fechaFin: '',
  diaCompleto: true,
  horaInicio: '',
  horaFin: '',
  consultorio: 'AMBOS',
  motivo: '',
});

@Component({
  selector: 'app-panel-bloqueos',
  imports: [Modal],
  templateUrl: './panel-bloqueos.html',
  styleUrl: './panel-bloqueos.css',
})
export class PanelBloqueos {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);

  protected readonly formatIsoDate = formatIsoDate;
  protected readonly blockScheduleLabel = blockScheduleLabel;
  protected readonly blockOfficeLabel = blockOfficeLabel;
  protected readonly timeOptions = blockTimeOptions();
  protected readonly MAX_REASON = MAX_REASON;
  protected readonly today = bogotaToday();

  protected readonly canEdit = computed(() => canEditBlocks(this.session.usuario()?.rol ?? 'SIN_ACCESO'));
  protected readonly isDoctor = computed(() => this.session.usuario()?.rol === 'DOCTOR');
  protected readonly desde = signal(this.today);
  protected readonly hasta = computed(() => addIsoDays(this.desde(), LIST_DAYS));
  protected readonly loading = signal(true);
  protected readonly example = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly statusMessage = signal('');
  protected readonly blocks = signal<ScheduleBlock[]>([]);

  protected readonly modal = signal<'closed' | 'create' | 'delete'>('closed');
  protected readonly form = signal<BlockFormValue>(EMPTY_FORM(this.today));
  protected readonly fieldErrors = signal<BlockErrors>({});
  protected readonly modalError = signal('');
  protected readonly conflicts = signal<BlockConflict[]>([]);
  protected readonly target = signal<ScheduleBlock | null>(null);
  protected readonly sending = signal(false);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.scheduleBlocks(this.desde(), this.hasta()).subscribe({
      next: (blocks) => {
        this.example.set(false);
        this.blocks.set(sortBlocks(blocks));
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        if (serverUnavailable(error)) {
          // Sin servidor: la lista empieza vacía y los cambios quedan solo en este equipo.
          this.example.set(true);
          this.blocks.set([]);
          return;
        }
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar los bloqueos. Inténtalo de nuevo.'));
      },
    });
  }

  protected chooseDesde(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value === this.desde()) {
      return;
    }
    this.desde.set(value);
    this.load();
  }

  protected showToday(): void {
    if (this.desde() !== this.today) {
      this.desde.set(this.today);
      this.load();
    }
  }

  /** «Miércoles 24 de diciembre de 2026». */
  protected dayLabel(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const weekday = new Intl.DateTimeFormat('es-CO', { weekday: 'long' }).format(new Date(year, month - 1, day));
    return `${weekday.charAt(0).toLocaleUpperCase('es-CO')}${weekday.slice(1)} ${formatIsoDate(iso)}`;
  }

  // ---------- Crear ----------

  protected openCreate(): void {
    this.form.set(EMPTY_FORM(this.desde() < this.today ? this.today : this.desde()));
    this.openModal('create');
  }

  protected setField(field: BlockField | 'consultorio', event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.form.update((form) => ({ ...form, [field]: value }));
    this.clearErrors(field);
  }

  protected setDiaCompleto(diaCompleto: boolean): void {
    this.form.update((form) => ({ ...form, diaCompleto }));
    this.clearErrors('horaInicio');
    this.clearErrors('horaFin');
  }

  protected fieldError(field: BlockField): string {
    return this.fieldErrors()[field] ?? '';
  }

  protected submitCreate(): void {
    if (this.sending()) {
      return;
    }
    const result = newBlockRequest(this.form(), this.today);
    if ('errors' in result) {
      this.fieldErrors.set(result.errors);
      return;
    }
    const { payload } = result;
    if (this.example()) {
      const created = exampleBlocks(payload.fecha, payload.fechaFin ?? payload.fecha).map((fecha) => ({
        id: `local-${crypto.randomUUID()}`,
        fecha,
        horaInicio: payload.horaInicio ?? null,
        horaFin: payload.horaFin ?? null,
        consultorio: payload.consultorio,
        diaCompleto: !payload.horaInicio,
        motivo: payload.motivo,
        creadoPor: this.session.usuario()?.nombre ?? null,
      }));
      this.finishCreate(created, ' (Solo en este ejemplo.)');
      return;
    }
    this.sending.set(true);
    this.modalError.set('');
    this.conflicts.set([]);
    this.api.createScheduleBlock(payload).subscribe({
      next: (created) => {
        this.sending.set(false);
        this.finishCreate(created, '');
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const code = apiErrorCode(error);
        if (code === 'SCHEDULE_BLOCK_CONFLICT') {
          this.conflicts.set(blockConflictsFromError(error));
        }
        if (code === 'PAST_DATE') {
          this.fieldErrors.set({ fecha: 'No se pueden bloquear fechas pasadas.' });
          return;
        }
        if (code === 'INVALID_BLOCK_TIME') {
          this.fieldErrors.set({ horaFin: apiErrorMessage(error, '') });
          return;
        }
        if (code === 'INVALID_RANGE' || code === 'BLOCK_RANGE_TOO_LARGE') {
          this.fieldErrors.set({
            fechaFin: code === 'INVALID_RANGE' ? 'La fecha final no puede ser anterior a la inicial.' : apiErrorMessage(error, ''),
          });
          return;
        }
        this.modalError.set(apiErrorMessage(error, 'No pudimos crear el bloqueo. Inténtalo de nuevo.'));
      },
    });
  }

  private finishCreate(created: ScheduleBlock[], suffix: string): void {
    const visible = created.filter((block) => block.fecha >= this.desde() && block.fecha <= this.hasta());
    this.blocks.update((blocks) => sortBlocks([...blocks, ...visible]));
    this.modal.set('closed');
    this.statusMessage.set(
      (created.length === 1 ? 'Quedó bloqueado 1 día.' : `Quedaron bloqueados ${created.length} días.`) + suffix,
    );
  }

  // ---------- Quitar ----------

  protected openDelete(block: ScheduleBlock): void {
    if (!this.canEdit()) {
      return;
    }
    this.target.set(block);
    this.openModal('delete');
  }

  protected submitDelete(): void {
    const block = this.target();
    if (!block || this.sending()) {
      return;
    }
    if (this.example()) {
      this.finishDelete(block);
      return;
    }
    this.sending.set(true);
    this.modalError.set('');
    this.api.deleteScheduleBlock(block.id).subscribe({
      next: () => {
        this.sending.set(false);
        this.finishDelete(block);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        if (apiErrorCode(error) === 'SCHEDULE_BLOCK_NOT_FOUND') {
          // Otra persona ya lo quitó: la lista queda igual que en el servidor.
          this.finishDelete(block);
          return;
        }
        this.modalError.set(apiErrorMessage(error, 'No pudimos quitar el bloqueo. Inténtalo de nuevo.'));
      },
    });
  }

  private finishDelete(block: ScheduleBlock): void {
    this.blocks.update((blocks) => blocks.filter((item) => item.id !== block.id));
    this.modal.set('closed');
    this.statusMessage.set(`Se quitó el bloqueo del ${formatIsoDate(block.fecha)}.`);
  }

  protected closeModal(): void {
    if (!this.sending()) {
      this.modal.set('closed');
    }
  }

  /** Enter en un campo de texto envía el formulario. */
  protected onEnter(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      event.preventDefault();
      this.submitCreate();
    }
  }

  private openModal(kind: 'create' | 'delete'): void {
    this.fieldErrors.set({});
    this.modalError.set('');
    this.conflicts.set([]);
    this.statusMessage.set('');
    this.modal.set(kind);
  }

  private clearErrors(field: string): void {
    this.fieldErrors.update((errors) => {
      const next = { ...errors } as Record<string, string>;
      delete next[field];
      return next as BlockErrors;
    });
    this.modalError.set('');
    this.conflicts.set([]);
  }
}

function sortBlocks(blocks: ScheduleBlock[]): ScheduleBlock[] {
  return [...blocks].sort(
    (left, right) =>
      left.fecha.localeCompare(right.fecha) || (left.horaInicio ?? '').localeCompare(right.horaInicio ?? ''),
  );
}

/** Días del rango sin domingos, como hace el servidor. */
function exampleBlocks(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addIsoDays(day, 1)) {
    const [year, month, date] = day.split('-').map(Number);
    if (new Date(Date.UTC(year, month - 1, date)).getUTCDay() !== 0) {
      days.push(day);
    }
  }
  return days;
}
