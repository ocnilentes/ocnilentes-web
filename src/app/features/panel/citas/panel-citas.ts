import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { Observable, Subject, Subscription, delay, filter, merge, switchMap, take, tap, timer } from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Appointment, Asistencia, Consultorio, ScheduleBlock, ScheduleException } from '../../../panel/panel.models';
import { blockFor, blockScheduleLabel } from '../../../panel/schedule-blocks';
import { exceptionFor, lunchLabel } from '../../../panel/schedule-exceptions';
import { PanelApi } from '../../../panel/panel-api.service';
import {
  LookupState,
  PatientFields,
  PatientNotice,
  clearAutofill,
  fillPatient,
  patientNotice,
} from '../../../panel/patient-lookup';
import {
  demoAppointments,
  forgetDemoAppointment,
  rememberDemoAppointment,
  replaceDemoAppointment,
} from '../../../panel/demo-appointments';
import {
  agendaRows,
  cedulaError,
  normalizeCedula,
  planRowSave,
  weekdayLabel,
} from '../../../panel/appointment-schedule';
import { bogotaToday, canEditAppointments, consultorioOf } from '../../../panel/panel-access';
import { apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { ASISTENCIA_OPTIONS, asistenciaLabel, attendanceTone, formatIsoDate } from '../../../panel/panel-text';
import { SessionStore } from '../../../panel/session.store';

/** Pausa al escribir la cédula antes de buscar al paciente. */
const LOOKUP_DEBOUNCE_MS = 600;
/**
 * Espera al salir de la cédula. El campo pierde el foco al presionar un botón: si el aviso saliera ya,
 * la fila crecería y el botón se correría antes de soltar, y ese clic se perdería.
 */
const LOOKUP_BLUR_MS = 300;
/** Lo que Guardar espera, como máximo, una búsqueda pendiente. */
const SAVE_WAIT_MS = 2000;
/** Desde que aparece un conflicto, Guardar no envía: un doble clic no cuenta como «dejarlos así». */
const CONFLICT_HOLD_MS = 800;
const CONFLICT_MESSAGE =
  'Los datos no coinciden con esa cédula. Usa los datos o pulsa Guardar otra vez para dejarlos así.';

interface RowDraft extends PatientFields {
  cedula: string;
  observacion: string;
  asistencia: Asistencia | '';
  error: string;
  saving: boolean;
  /** Búsqueda del paciente por la cédula de la fila; null si no hay aviso que mostrar. */
  busqueda: LookupState | null;
  /**
   * Guardar espera la búsqueda, o se detuvo porque los datos no coinciden: la cita que había en esa
   * hora. La recarga que hace otra fila al guardarse respeta este borrador solo si sigue idéntica.
   */
  pendiente: { cita: Appointment | null } | null;
  /** Cuándo apareció el conflicto que se ve en la fila (`performance.now()`). */
  conflictoDesde: number | null;
}

interface SheetLine {
  hora: string;
  lunch: boolean;
  cita: Appointment | null;
  /** Bloqueo que cubre la hora (sin cita): no se puede agendar. */
  bloqueo: ScheduleBlock | null;
}

interface SheetDay {
  fecha: string;
  weekday: string;
  closed: boolean;
  lines: SheetLine[];
}

const EMPTY_DRAFT: RowDraft = {
  nombre: '',
  cedula: '',
  telefono: '',
  observacion: '',
  asistencia: '',
  error: '',
  saving: false,
  auto: {},
  busqueda: null,
  pendiente: null,
  conflictoDesde: null,
};

@Component({
  selector: 'app-panel-citas',
  imports: [ReactiveFormsModule, FormsModule],
  templateUrl: './panel-citas.html',
  styleUrl: './panel-citas.css',
})
export class PanelCitas {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);
  private readonly formBuilder = inject(FormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly asistenciaLabel = asistenciaLabel;
  protected readonly usuario = this.session.usuario;
  protected readonly canEdit = computed(() => canEditAppointments(this.usuario()?.rol ?? 'DOCTOR'));
  protected readonly fecha = signal(bogotaToday());
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly example = signal(false);
  protected readonly citas = signal<Appointment[]>([]);
  private readonly known = signal<Appointment[]>([]);
  protected readonly drafts = signal<Record<string, RowDraft>>({});
  /** Bloqueos de agenda del día; si no se pueden leer, la grilla sigue sin marcarlos. */
  protected readonly bloqueos = signal<ScheduleBlock[]>([]);
  /** Horarios especiales del día; si no se pueden leer, la grilla usa el horario normal. */
  private readonly exceptions = signal<ScheduleException[]>([]);
  /**
   * Horas con un Guardar sin resolver en la última recarga. Su fila se muestra aunque el horario
   * especial que la trae aún no llegue o no se pueda leer: sin fila se perdería lo escrito.
   */
  private readonly keptHours = signal<string[]>([]);
  protected readonly consultorio = this.formBuilder.nonNullable.control<'A' | 'B'>('A');
  private readonly chosen = toSignal(this.consultorio.valueChanges, { initialValue: 'A' as const });
  protected readonly activeConsultorio = computed(() => {
    const usuario = this.usuario();
    if (usuario?.rol === 'DOCTOR') {
      return consultorioOf(usuario);
    }
    return this.chosen();
  });
  protected readonly isToday = computed(() => this.fecha() === bogotaToday());
  protected readonly heading = computed(() =>
    this.isToday() ? 'Citas de hoy' : `Citas del ${formatIsoDate(this.fecha())}`,
  );
  protected readonly specialHours = computed(() => {
    const consultorio = this.activeConsultorio();
    return consultorio ? exceptionFor(this.exceptions(), consultorio, this.fecha()) : null;
  });
  protected readonly days = computed<SheetDay[]>(() => {
    const consultorio = this.activeConsultorio();
    const fecha = this.fecha();
    if (!consultorio) {
      return [];
    }
    const lines = agendaRows(
      consultorio,
      fecha,
      this.specialHours(),
      [...this.citas().map((cita) => cita.hora), ...this.keptHours()],
    );
    return [
      {
        fecha,
        weekday: weekdayLabel(fecha),
        closed: lines.length === 0,
        lines: lines.map((line) => {
          const cita =
            this.citas().find((cita) => cita.fecha === fecha && cita.hora === line.hora && cita.consultorio === consultorio) ??
            null;
          const bloqueo = !line.lunch && !cita ? blockFor(this.bloqueos(), consultorio, fecha, line.hora) : null;
          return { ...line, cita, bloqueo };
        }),
      },
    ];
  });

  /** Búsquedas de paciente en curso (o en pausa), una por fila. */
  private readonly lookups = new Map<string, Subscription>();
  /** Fila cuya cédula perdió el foco: se acorta la pausa. */
  private readonly cedulaBlur = new Subject<string>();

  /** Fila que se quiere guardar: su búsqueda sale ya. */
  private readonly saveNow = new Subject<string>();
  /** Fila cuya búsqueda terminó, bien o mal. */
  private readonly lookupDone = new Subject<string>();
  /** Guardar en espera de la búsqueda, uno por fila. */
  private readonly waits = new Map<string, Subscription>();
  /** Fecha y consultorio de los borradores. */
  private grid = '';

  constructor() {
    this.destroyRef.onDestroy(() => this.dropDrafts());
    this.consultorio.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.load());
    this.load();
  }

  protected showToday(): void {
    const today = bogotaToday();
    if (this.fecha() === today) {
      return;
    }
    this.fecha.set(today);
    this.load();
  }

  protected chooseDate(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value === this.fecha()) {
      return;
    }
    this.fecha.set(value);
    this.load();
  }

  protected retry(): void {
    this.load();
  }

  protected draft(fecha: string, hora: string): RowDraft {
    return this.drafts()[rowKey(fecha, hora)] ?? EMPTY_DRAFT;
  }

  protected lineClass(fecha: string, line: SheetLine): string {
    if (line.lunch) {
      return 'lunch';
    }
    if (line.bloqueo) {
      return 'blocked';
    }
    const value = this.canEdit() ? this.draft(fecha, line.hora).asistencia : line.cita?.asistencia;
    return attendanceTone(value);
  }

  /** «Martes · 1 de diciembre de 2026». */
  protected dayLabel(day: SheetDay): string {
    const [year, month, date] = day.fecha.split('-').map(Number);
    const weekday = new Intl.DateTimeFormat('es-CO', { weekday: 'long' }).format(new Date(year, month - 1, date));
    return `${weekday.charAt(0).toLocaleUpperCase('es-CO')}${weekday.slice(1)} · ${formatIsoDate(day.fecha)}`;
  }

  /** «Bloqueado · Día completo · Vacaciones». */
  protected blockedLabel(bloqueo: ScheduleBlock): string {
    return ['Bloqueado', blockScheduleLabel(bloqueo), bloqueo.motivo].filter(Boolean).join(' · ');
  }

  /** «Horario especial: 07:00 a 15:00 · Almuerzo 12:00 a 13:00 · Cirugía». */
  protected specialHoursLabel(exception: ScheduleException): string {
    const lunch = exception.almuerzoInicio ? `Almuerzo ${lunchLabel(exception)}` : lunchLabel(exception);
    return [`Horario especial: ${exception.entrada} a ${exception.salida}`, lunch, exception.motivo]
      .filter(Boolean)
      .join(' · ');
  }

  protected pillClass(value: string | null | undefined): string {
    return `pill ${attendanceTone(value) || 'tone-none'}`;
  }

  protected asistenciaOptions(current: string): { value: string; label: string }[] {
    if (current === 'CANCELO') {
      return [...ASISTENCIA_OPTIONS, { value: 'CANCELO', label: asistenciaLabel('CANCELO') }];
    }
    return ASISTENCIA_OPTIONS;
  }

  protected dirty(fecha: string, hora: string, cita: Appointment | null): boolean {
    const draft = this.draft(fecha, hora);
    return (
      draft.nombre !== (cita?.nombre ?? '') ||
      draft.cedula !== (cita?.cedula ?? '') ||
      draft.telefono !== (cita?.telefono ?? '') ||
      draft.observacion !== (cita?.observacion ?? '') ||
      draft.asistencia !== (cita?.asistencia ?? '')
    );
  }

  protected setAsistencia(fecha: string, hora: string, value: string): void {
    const key = rowKey(fecha, hora);
    this.cancelWait(key);
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), asistencia: value as RowDraft['asistencia'], error: '' },
    }));
  }

  protected setField(fecha: string, hora: string, field: 'nombre' | 'cedula' | 'telefono' | 'observacion' | 'asistencia', event: Event): void {
    const key = rowKey(fecha, hora);
    const value = (event.target as HTMLInputElement).value;
    this.cancelWait(key);
    this.patchDraft(key, (draft) => ({
      [field]: value,
      error: '',
      // Lo que alguien edita deja de ser autocompletado: ya no se borra al corregir la cédula.
      auto: { ...draft.auto, [field]: false },
      telefonoPorConfirmar: field !== 'telefono' && draft.telefonoPorConfirmar,
    }));
  }

  /** Al cambiar la cédula se descarta lo del paciente anterior y se programa la búsqueda del nuevo. */
  protected setCedula(fecha: string, hora: string, cita: Appointment | null, event: Event): void {
    const key = rowKey(fecha, hora);
    const previous = normalizeCedula(this.draft(fecha, hora).cedula);
    this.setField(fecha, hora, 'cedula', event);
    const cedula = normalizeCedula(this.draft(fecha, hora).cedula);
    if (cedula === previous) {
      return;
    }
    this.cancelLookup(key);
    if (cita && (!cedula || cedula === normalizeCedula(cita.cedula))) {
      // Volvió a la cédula guardada, o la vació: sin los datos de la cita, una fila vacía la borraría.
      this.patchDraft(key, (draft) => clearAutofill(draft, cita));
      return;
    }
    this.patchDraft(key, (draft) => clearAutofill(draft));
    if (!this.canEdit() || this.example() || cedulaError(cedula)) {
      return;
    }
    this.lookups.set(
      key,
      merge(
        timer(LOOKUP_DEBOUNCE_MS),
        this.cedulaBlur.pipe(
          filter((row) => row === key),
          delay(LOOKUP_BLUR_MS),
        ),
        this.saveNow.pipe(filter((row) => row === key)),
      )
        .pipe(
          take(1),
          // La sesión pudo perderse durante la pausa.
          filter(() => this.canEdit()),
          tap(() => this.patchDraft(key, () => ({ busqueda: { estado: 'buscando' } }))),
          switchMap(() => this.api.lookupPatient(cedula)),
        )
        .subscribe({
          next: (paciente) => {
            this.patchDraft(key, (draft) => ({
              ...fillPatient(draft, paciente),
              busqueda: { estado: 'listo', paciente },
              // «Escribe nombre…» ya no aplica si la búsqueda trajo los datos.
              error: paciente.encontrado ? '' : draft.error,
            }));
            this.lookupDone.next(key);
          },
          error: (error: unknown) => {
            this.patchDraft(key, () => ({ busqueda: { estado: 'error' } }));
            if (error instanceof HttpErrorResponse && error.status === 401) {
              this.cancelWait(key);
            }
            this.lookupDone.next(key);
          },
        }),
    );
  }

  /** Al salir del campo se busca a los 300 ms, o antes si a la pausa le quedaba menos. */
  protected lookupNow(fecha: string, hora: string): void {
    this.cedulaBlur.next(rowKey(fecha, hora));
  }

  protected autofilled(fecha: string, hora: string, field: 'nombre' | 'telefono'): boolean {
    const draft = this.draft(fecha, hora);
    return !!draft.auto[field] && !!draft[field];
  }

  protected notice(fecha: string, hora: string): PatientNotice | null {
    const draft = this.draft(fecha, hora);
    return patientNotice(draft.busqueda, draft);
  }

  /** «Usar datos»: reemplaza lo escrito por lo registrado. El botón desaparece: el foco pasa al nombre. */
  protected usePatient(fecha: string, hora: string): void {
    this.patchDraft(rowKey(fecha, hora), (draft) =>
      draft.busqueda?.estado === 'listo'
        ? { ...fillPatient(draft, draft.busqueda.paciente, true), error: '' }
        : {},
    );
    this.host.querySelector<HTMLElement>(`[aria-label="Nombre ${hora}"]`)?.focus();
  }

  /** Enter sostenido sobre Guardar es una sola pulsación. */
  protected ignoreRepeat(event: Event): void {
    if ((event as KeyboardEvent).repeat) {
      event.preventDefault();
    }
  }

  protected save(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    const draft = this.draft(fecha, hora);
    const consultorio = this.activeConsultorio();
    const plan = planRowSave(draft, Boolean(cita));
    if (draft.saving || this.waits.has(key)) {
      return;
    }
    if (draft.conflictoDesde !== null && performance.now() - draft.conflictoDesde < CONFLICT_HOLD_MS) {
      this.patchDraft(key, () => ({ pendiente: draft.pendiente ?? { cita } }));
      this.setDraftError(key, draft.error || CONFLICT_MESSAGE);
      return;
    }
    if (!consultorio || plan.type === 'idle') {
      return;
    }
    if (plan.type === 'invalid') {
      this.setDraftError(key, plan.message);
      return;
    }
    if (plan.type === 'write' && this.cedulaTaken(fecha, plan.cedula, cita?.id ?? null, key)) {
      this.setDraftError(key, 'Esa cédula ya tiene una cita ese día.');
      return;
    }
    const request: Observable<unknown> | null =
      plan.type === 'clear' && cita
        ? this.api.deleteAppointment(cita.id)
        : plan.type === 'write' && cita
          ? this.api.updateAppointment(cita.id, rowPayload(plan))
          : plan.type === 'write'
            ? this.api.createAppointment({ ...rowPayload(plan), fecha, hora, consultorio })
            : null;
    if (!request) {
      return;
    }
    const send = () => {
      const busqueda = this.draft(fecha, hora).busqueda;
      this.cancelLookup(key);
      this.patchDraft(key, () => ({ saving: true, error: '', pendiente: null }));
      request.subscribe({
        next: () => {
          this.load();
        },
        error: (error: unknown) => {
          if (serverUnavailable(error)) {
            this.keepLocal(fecha, hora, consultorio, plan, cita);
            this.load();
            return;
          }
          this.setDraftError(key, apiErrorMessage(error, 'No pudimos guardar la fila. Inténtalo de nuevo.'));
          // Vuelve el aviso del paciente, si la fila sigue con la cédula que se buscó.
          this.patchDraft(key, (current) =>
            busqueda?.estado === 'listo' &&
            !current.busqueda &&
            normalizeCedula(current.cedula) === normalizeCedula(draft.cedula)
              ? { busqueda }
              : {},
          );
        },
      });
    };
    const lookup = this.lookups.get(key);
    if (plan.type === 'write' && lookup && !lookup.closed) {
      this.sendAfterLookup(key, cita, send);
      return;
    }
    send();
  }

  /**
   * Guardar con la búsqueda pendiente: la lanza ya y espera su resultado, 2 s como máximo. Si lo
   * escrito no es del paciente no envía; otro Guardar, ya sin búsqueda pendiente, sí lo hace.
   */
  private sendAfterLookup(key: string, cita: Appointment | null, send: () => void): void {
    this.waits.set(
      key,
      merge(this.lookupDone.pipe(filter((row) => row === key)), timer(SAVE_WAIT_MS))
        .pipe(take(1))
        .subscribe(() => {
          this.waits.delete(key);
          const conflict = inConflict(this.drafts()[key] ?? EMPTY_DRAFT);
          if (this.canEdit() && !conflict) {
            send();
            return;
          }
          this.setDraftError(key, conflict ? CONFLICT_MESSAGE : '');
        }),
    );
    this.patchDraft(key, () => ({ saving: true, error: '', pendiente: { cita } }));
    this.saveNow.next(key);
  }

  /** Suelta un Guardar en espera: la fila vuelve a ser editable y no se envía nada. */
  private cancelWait(key: string): void {
    const wait = this.waits.get(key);
    if (wait) {
      wait.unsubscribe();
      this.waits.delete(key);
      this.patchDraft(key, () => ({ saving: false }));
    }
  }

  private keepLocal(
    fecha: string,
    hora: string,
    consultorio: Consultorio,
    plan: ReturnType<typeof planRowSave>,
    cita: Appointment | null,
  ): void {
    if (plan.type === 'clear' && cita) {
      forgetDemoAppointment(cita.id);
      return;
    }
    if (plan.type !== 'write') {
      return;
    }
    const next: Appointment = {
      id: cita?.id ?? `local-${crypto.randomUUID()}`,
      fecha,
      hora,
      consultorio,
      nombre: plan.nombre,
      cedula: plan.cedula,
      telefono: plan.telefono,
      observacion: plan.observacion,
      asistencia: plan.asistencia,
      origen: cita?.origen ?? 'MANUAL',
    };
    if (cita) {
      replaceDemoAppointment(next);
      return;
    }
    rememberDemoAppointment(next);
  }

  private cedulaTaken(fecha: string, cedula: string, exceptId: string | null, exceptKey: string): boolean {
    const saved = this.known().some((cita) => cita.fecha === fecha && cita.cedula === cedula && cita.id !== exceptId);
    const pending = Object.entries(this.drafts()).some(([key, draft]) => {
      if (key === exceptKey || !key.startsWith(`${fecha}|`)) {
        return false;
      }
      return normalizeCedula(draft.cedula) === cedula && draft.nombre.trim().length > 0;
    });
    return saved || pending;
  }

  private patchDraft(key: string, change: (draft: RowDraft) => Partial<RowDraft>): void {
    this.drafts.update((current) => {
      const draft = current[key] ?? EMPTY_DRAFT;
      const next = { ...draft, ...change(draft) };
      const conflict = inConflict(next);
      next.conflictoDesde = conflict ? (draft.conflictoDesde ?? performance.now()) : null;
      if (next.pendiente && !this.waits.has(key) && !conflict) {
        // Ni espera ni conflicto: vuelve a ser una fila como cualquier otra.
        next.pendiente = null;
      }
      return { ...current, [key]: next };
    });
  }

  /** Corta la pausa o la petición de la fila y quita su aviso. */
  private cancelLookup(key: string): void {
    this.lookups.get(key)?.unsubscribe();
    this.lookups.delete(key);
    this.patchDraft(key, () => ({ busqueda: null }));
  }

  /** Corta las búsquedas, menos las de filas con un Guardar pendiente. */
  private cancelLookups(): void {
    for (const [key, lookup] of this.lookups) {
      if (!this.drafts()[key]?.pendiente) {
        lookup.unsubscribe();
        this.lookups.delete(key);
      }
    }
  }

  /** Olvida todo lo escrito, con sus búsquedas y sus Guardar en espera. */
  private dropDrafts(): void {
    this.waits.forEach((wait) => wait.unsubscribe());
    this.waits.clear();
    this.drafts.set({});
    this.cancelLookups();
  }

  private setDraftError(key: string, message: string): void {
    this.patchDraft(key, () => ({ saving: false, error: message }));
    // El servidor puede rechazar un guardado cuando ya se salió de la vista.
    if (message && !this.destroyRef.destroyed) {
      const working = this.workingRow();
      const top = working?.getBoundingClientRect().top ?? 0;
      afterNextRender(() => this.revealMessage(key.split('|')[1], working, top), { injector: this.injector });
    }
  }

  /**
   * El mensaje sale debajo de la fila: en la última visible quedaría tapado. Se desplaza lo justo, y
   * solo si la persona sigue en esa fila. Si no, la fila en la que trabaja se queda donde estaba
   * (`top`), aunque el mensaje haya crecido más arriba: así no se mueve bajo un clic en curso.
   */
  private revealMessage(hora: string, working: Element | null, top: number): void {
    const message = this.host.querySelector(`.row-error[data-hora="${hora}"]`);
    if (!message) {
      return;
    }
    const line = message.previousElementSibling;
    const focused = document.activeElement;
    if ((line?.contains(focused) || message.contains(focused)) && inView(line?.querySelector('.row-save'))) {
      message.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const table = message.closest('.table-scroll');
    if (table && working?.isConnected) {
      table.scrollTop += working.getBoundingClientRect().top - top;
    }
  }

  /** La fila con el foco o, si no está a la vista, la del centro de la tabla. */
  private workingRow(): Element | null {
    const focused = document.activeElement?.closest('.agenda tr') ?? null;
    if (inView(focused)) {
      return focused;
    }
    const table = this.host.querySelector('.table-scroll')?.getBoundingClientRect();
    return table
      ? (document
          .elementFromPoint?.((table.left + table.right) / 2, (table.top + table.bottom) / 2)
          ?.closest('.agenda tr') ?? null)
      : null;
  }

  private resetDrafts(): void {
    const current = this.drafts();
    const next: Record<string, RowDraft> = {};
    this.keptHours.set(
      Object.keys(current)
        .filter((key) => current[key].pendiente)
        .map((key) => key.split('|')[1]),
    );
    for (const day of this.days()) {
      for (const line of day.lines) {
        if (line.lunch) {
          continue;
        }
        const key = rowKey(day.fecha, line.hora);
        const pendiente = current[key]?.pendiente;
        if (pendiente && sameAppointment(pendiente.cita, line.cita)) {
          // El plazo del conflicto cuenta desde que la fila vuelve a verse.
          const conflictoDesde = inConflict(current[key]) ? performance.now() : null;
          next[key] = { ...current[key], conflictoDesde };
          continue;
        }
        this.cancelWait(key);
        next[key] = {
          nombre: line.cita?.nombre ?? '',
          cedula: line.cita?.cedula ?? '',
          telefono: line.cita?.telefono ?? '',
          observacion: line.cita?.observacion ?? '',
          asistencia: line.cita?.asistencia ?? '',
          error: pendiente
            ? 'Esta hora cambió mientras tanto y lo que escribiste no se guardó.'
            : '',
          saving: false,
          auto: {},
          busqueda: null,
          pendiente: null,
          conflictoDesde: null,
        };
      }
    }
    this.drafts.set(next);
    // Después de restaurar: ninguna búsqueda vieja puede ofrecer datos sobre una fila restaurada.
    this.cancelLookups();
  }

  private load(): void {
    const usuario = this.usuario();
    const consultorio = this.activeConsultorio();
    const grid = `${this.fecha()}|${consultorio}`;
    if (grid !== this.grid) {
      this.grid = grid;
      this.dropDrafts();
    }
    this.cancelLookups();
    if (!usuario) {
      return;
    }
    if (!consultorio) {
      this.citas.set([]);
      this.errorMessage.set('Tu usuario no tiene consultorio asignado.');
      return;
    }
    const fecha = this.fecha();
    this.loading.set(true);
    this.errorMessage.set('');
    this.example.set(false);
    this.loadBlocks(fecha);
    this.loadExceptions(fecha);
    this.api.appointments({ from: fecha, to: fecha, consultorio }).subscribe({
      next: (citas) => {
        this.known.set(citas);
        this.citas.set(citas.filter((cita) => cita.consultorio === consultorio && cita.fecha === fecha));
        this.resetDrafts();
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (serverUnavailable(error)) {
          const source = demoAppointments();
          this.known.set(source);
          this.citas.set(source.filter((cita) => cita.consultorio === consultorio && cita.fecha === fecha));
          this.resetDrafts();
          this.example.set(true);
          this.errorMessage.set('');
        } else {
          this.citas.set([]);
          this.example.set(false);
          this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar las citas. Inténtalo de nuevo.'));
        }
        this.loading.set(false);
      },
    });
  }

  private loadExceptions(fecha: string): void {
    this.exceptions.set([]);
    this.api.scheduleExceptions(fecha, fecha).subscribe({
      next: (exceptions) => {
        if (this.fecha() === fecha) {
          this.exceptions.set(exceptions);
        }
      },
      // Sin ellos la grilla muestra el horario normal; el servidor valida igual la hora al guardar.
      error: () => this.exceptions.set([]),
    });
  }

  private loadBlocks(fecha: string): void {
    this.bloqueos.set([]);
    this.api.scheduleBlocks(fecha, fecha).subscribe({
      next: (bloqueos) => {
        if (this.fecha() === fecha) {
          this.bloqueos.set(bloqueos);
        }
      },
      // Sin bloqueos legibles la grilla sigue igual; el servidor rechaza igual una hora bloqueada.
      error: () => this.bloqueos.set([]),
    });
  }
}

/** Se ve, al menos en parte, dentro de la zona de la tabla que no tapa el encabezado fijo. */
function inView(element: Element | null | undefined): boolean {
  const table = element?.closest('.table-scroll')?.getBoundingClientRect();
  const head = element?.closest('table')?.querySelector('th')?.getBoundingClientRect();
  if (!element || !table || !head) {
    return false;
  }
  const box = element.getBoundingClientRect();
  return (
    box.bottom > Math.max(table.top, head.bottom, 0) &&
    box.top < Math.min(table.bottom, window.innerHeight) &&
    box.right > Math.max(table.left, 0) &&
    box.left < Math.min(table.right, window.innerWidth)
  );
}

/** Lo escrito no es del paciente encontrado: el aviso ofrece «Usar datos». */
function inConflict(draft: RowDraft): boolean {
  return !!patientNotice(draft.busqueda, draft)?.reemplazable;
}

/** Todos los campos, no solo el id: otra persona pudo pasar la misma cita a otro paciente. */
function sameAppointment(left: Appointment | null, right: Appointment | null): boolean {
  if (!left || !right) {
    return left === right;
  }
  const fields = Object.keys({ ...left, ...right }) as (keyof Appointment)[];
  return fields.every((field) => left[field] === right[field]);
}

function rowKey(fecha: string, hora: string): string {
  return `${fecha}|${hora}`;
}

function rowPayload(plan: { nombre: string; cedula: string; telefono: string; observacion: string; asistencia: Asistencia | null }) {
  return {
    nombre: plan.nombre,
    cedula: plan.cedula,
    telefono: plan.telefono,
    observacion: plan.observacion,
    asistencia: plan.asistencia,
  };
}

