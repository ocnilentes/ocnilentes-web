import { Component, computed, inject, signal } from '@angular/core';
import { apiErrorCode, apiErrorMessage } from '../../../panel/auth.interceptor';
import { weekdayOf } from '../../../panel/appointment-schedule';
import { addIsoDays, bogotaToday, canEditBlocks } from '../../../panel/panel-access';
import { PanelApi } from '../../../panel/panel-api.service';
import { formatIsoDate } from '../../../panel/panel-text';
import { blockConflictsFromError } from '../../../panel/panel-wire';
import { BlockConflict, ScheduleException } from '../../../panel/panel.models';
import { MAX_REASON } from '../../../panel/schedule-blocks';
import {
  ExceptionErrors,
  ExceptionField,
  ExceptionFormValue,
  exceptionForm,
  exceptionRequest,
  exceptionTimeOptions,
  lunchLabel,
  newExceptionForm,
  withDate,
} from '../../../panel/schedule-exceptions';
import { SessionStore } from '../../../panel/session.store';
import { Modal } from '../../../shared/modal';

/** Días que se listan desde la fecha elegida. */
const LIST_DAYS = 60;

/** Campo del formulario al que pertenece cada error del servidor. */
const ERROR_FIELD: Record<string, ExceptionField> = {
  PAST_DATE: 'fecha',
  CLINIC_CLOSED: 'fecha',
  INVALID_RANGE: 'fechaFin',
  EXCEPTION_RANGE_TOO_LARGE: 'fechaFin',
  INVALID_SCHEDULE_TIME: 'salida',
  INVALID_LUNCH_TIME: 'almuerzoFin',
  REASON_TOO_LONG: 'motivo',
};

@Component({
  selector: 'app-panel-horarios',
  imports: [Modal],
  templateUrl: './panel-horarios.html',
  // Misma tabla y formulario que Bloqueos.
  styleUrl: '../bloqueos/panel-bloqueos.css',
})
export class PanelHorarios {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);

  protected readonly formatIsoDate = formatIsoDate;
  protected readonly lunchLabel = lunchLabel;
  protected readonly timeOptions = exceptionTimeOptions();
  protected readonly MAX_REASON = MAX_REASON;
  protected readonly AMBOS_HINT =
    'Los dos quedan con estas mismas horas. Si alguno ya tenía un horario especial ese día, se reemplaza.';
  protected readonly today = bogotaToday();

  /** Mismos permisos que los bloqueos: la doctora solo consulta. */
  protected readonly canEdit = computed(() => canEditBlocks(this.session.usuario()?.rol ?? 'SIN_ACCESO'));
  protected readonly desde = signal(this.today);
  protected readonly hasta = computed(() => addIsoDays(this.desde(), LIST_DAYS));
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal('');
  protected readonly statusMessage = signal('');
  protected readonly exceptions = signal<ScheduleException[]>([]);

  protected readonly modal = signal<'closed' | 'form' | 'delete'>('closed');
  /** Horario que se edita o se quita; null al crear. */
  protected readonly target = signal<ScheduleException | null>(null);
  protected readonly form = signal<ExceptionFormValue>(newExceptionForm('A', this.today));
  protected readonly fieldErrors = signal<ExceptionErrors>({});
  protected readonly modalError = signal('');
  protected readonly conflicts = signal<BlockConflict[]>([]);
  protected readonly sending = signal(false);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.scheduleExceptions(this.desde(), this.hasta()).subscribe({
      next: (exceptions) => {
        this.exceptions.set(exceptions);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar los horarios. Inténtalo de nuevo.'));
      },
    });
  }

  protected chooseDesde(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value !== this.desde()) {
      this.desde.set(value);
      this.load();
    }
  }

  protected showToday(): void {
    if (this.desde() !== this.today) {
      this.desde.set(this.today);
      this.load();
    }
  }

  /** «Martes 29 de diciembre de 2026». */
  protected dayLabel(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const weekday = new Intl.DateTimeFormat('es-CO', { weekday: 'long' }).format(new Date(year, month - 1, day));
    return `${weekday.charAt(0).toLocaleUpperCase('es-CO')}${weekday.slice(1)} ${formatIsoDate(iso)}`;
  }

  protected openCreate(): void {
    let fecha = this.desde() < this.today ? this.today : this.desde();
    if (weekdayOf(fecha) === 0) {
      fecha = addIsoDays(fecha, 1);
    }
    this.form.set(newExceptionForm('A', fecha));
    this.openModal('form', null);
  }

  protected openEdit(exception: ScheduleException): void {
    this.form.set(exceptionForm(exception));
    this.openModal('form', exception);
  }

  protected openDelete(exception: ScheduleException): void {
    this.openModal('delete', exception);
  }

  protected setField(field: ExceptionField, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.form.update((form) => (field === 'fecha' ? withDate(form, value) : { ...form, [field]: value }));
    this.clearErrors();
  }

  /** Cada consultorio tiene su horario normal: al cambiarlo se parte del suyo. */
  protected setConsultorio(event: Event): void {
    const consultorio = (event.target as HTMLSelectElement).value as ExceptionFormValue['consultorio'];
    this.form.update((form) =>
      // «Ambos» usa las horas que ya están en el formulario; al editar tampoco se pierden.
      consultorio === 'AMBOS' || this.target()
        ? { ...form, consultorio }
        : {
            ...newExceptionForm(consultorio, form.fecha || this.today),
            fecha: form.fecha,
            fechaFin: form.fechaFin,
            motivo: form.motivo,
          },
    );
    this.clearErrors();
  }

  protected setConAlmuerzo(event: Event): void {
    const conAlmuerzo = (event.target as HTMLInputElement).checked;
    this.form.update((form) => ({ ...form, conAlmuerzo }));
    this.clearErrors();
  }

  protected fieldError(field: ExceptionField): string {
    return this.fieldErrors()[field] ?? '';
  }

  protected submitForm(): void {
    if (this.sending()) {
      return;
    }
    const result = exceptionRequest(this.form(), this.today);
    if ('errors' in result) {
      this.fieldErrors.set(result.errors);
      return;
    }
    this.sending.set(true);
    this.clearErrors();
    this.api.saveScheduleException(result.payload).subscribe({
      next: (saved) => {
        this.sending.set(false);
        this.modal.set('closed');
        const dias = new Set(saved.map((item) => item.fecha)).size;
        const donde = result.payload.consultorio ? '' : ' en ambos consultorios';
        this.statusMessage.set(
          dias === 1
            ? `Se guardó el horario del ${formatIsoDate(saved[0].fecha)}${donde}.`
            : `Se guardó el horario de ${dias} días${donde}.`,
        );
        this.load();
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const message = apiErrorMessage(error, 'No pudimos guardar el horario. Inténtalo de nuevo.');
        const code = apiErrorCode(error) ?? '';
        const field = ERROR_FIELD[code];
        if (field) {
          this.fieldErrors.set({
            [field]: code === 'PAST_DATE' ? 'No se puede cambiar el horario de fechas pasadas.' : message,
          });
          return;
        }
        this.conflicts.set(blockConflictsFromError(error));
        this.modalError.set(message);
      },
    });
  }

  protected submitDelete(): void {
    const exception = this.target();
    if (!exception || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.clearErrors();
    const finish = () => {
      this.sending.set(false);
      this.modal.set('closed');
      this.exceptions.update((items) => items.filter((item) => item.id !== exception.id));
      this.statusMessage.set(`El ${formatIsoDate(exception.fecha)} vuelve al horario normal.`);
    };
    this.api.deleteScheduleException(exception.id).subscribe({
      next: finish,
      error: (error: unknown) => {
        if (apiErrorCode(error) === 'SCHEDULE_EXCEPTION_NOT_FOUND') {
          // Otra persona ya lo quitó.
          finish();
          return;
        }
        this.sending.set(false);
        this.conflicts.set(blockConflictsFromError(error));
        this.modalError.set(apiErrorMessage(error, 'No pudimos quitar el horario. Inténtalo de nuevo.'));
      },
    });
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
      this.submitForm();
    }
  }

  private openModal(kind: 'form' | 'delete', target: ScheduleException | null): void {
    if (!this.canEdit()) {
      return;
    }
    this.target.set(target);
    this.clearErrors();
    this.statusMessage.set('');
    this.modal.set(kind);
  }

  private clearErrors(): void {
    this.fieldErrors.set({});
    this.modalError.set('');
    this.conflicts.set([]);
  }
}
