import { HttpErrorResponse } from '@angular/common/http';
import { Component, DOCUMENT, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import {
  Observable,
  Subject,
  Subscription,
  catchError,
  delay,
  filter,
  forkJoin,
  fromEvent,
  interval,
  merge,
  of,
  switchMap,
  take,
  tap,
  timeout,
  timer,
} from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Appointment, Asistencia, Consultorio, ScheduleBlock, ScheduleException } from '../../../panel/panel.models';
import {
  REFRESH_MS,
  REFRESH_TIMEOUT_MS,
  RowConflict,
  canKeepMine,
  conflictText,
  mergeMine,
  rowConflict,
  sameFields,
} from '../../../panel/appointment-refresh';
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
  additionalHours,
  agendaRows,
  cedulaError,
  normalizeCedula,
  planRowSave,
  weekdayLabel,
} from '../../../panel/appointment-schedule';
import { bogotaToday, canEditAppointments, consultorioOf } from '../../../panel/panel-access';
import { apiErrorCode, apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { ASISTENCIA_OPTIONS, asistenciaLabel, attendanceTone, formatIsoDate } from '../../../panel/panel-text';
import { SessionStore } from '../../../panel/session.store';
import { Modal } from '../../../shared/modal';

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

/** Rechazos que indican que la agenda en pantalla está atrasada. */
const OUTDATED_CODES = new Set(['SLOT_TAKEN', 'APPOINTMENT_NOT_FOUND', 'CONFLICT']);

interface RowDraft extends PatientFields {
  cedula: string;
  observacion: string;
  asistencia: Asistencia | '';
  error: string;
  saving: boolean;
  /** Búsqueda del paciente por la cédula de la fila; null si no hay aviso que mostrar. */
  busqueda: LookupState | null;
  /** Desde cuándo se ve que lo escrito no es del paciente de esa cédula (`performance.now()`). */
  avisoDesde: number | null;
  /** Cita que se veía al empezar a editar: con ella se sabe si cambió en el servidor. */
  base: Appointment | null;
  /** La cita o la hora cambió en el servidor con esta fila a medio escribir. */
  conflicto: RowConflict | null;
}

interface SheetLine {
  hora: string;
  lunch: boolean;
  cita: Appointment | null;
  /** Bloqueo que cubre la hora (sin cita): no se puede agendar. */
  bloqueo: ScheduleBlock | null;
  /** Por fuera del horario a propósito: guardado, o la fila que se acaba de agregar. */
  adicional: boolean;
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
  avisoDesde: null,
  base: null,
  conflicto: null,
};

@Component({
  selector: 'app-panel-citas',
  imports: [ReactiveFormsModule, FormsModule, Modal],
  templateUrl: './panel-citas.html',
  styleUrl: './panel-citas.css',
})
export class PanelCitas {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);
  private readonly formBuilder = inject(FormBuilder);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  protected readonly asistenciaLabel = asistenciaLabel;
  protected readonly conflictText = conflictText;
  protected readonly canKeepMine = canKeepMine;
  protected readonly formatIsoDate = formatIsoDate;
  protected readonly usuario = this.session.usuario;
  protected readonly canEdit = computed(() => canEditAppointments(this.usuario()?.rol ?? 'DOCTOR'));
  protected readonly fecha = signal(bogotaToday());
  protected readonly loading = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly example = signal(false);
  /** Falló el último refresco automático: lo que se ve puede estar atrasado. */
  protected readonly stale = signal(false);
  protected readonly citas = signal<Appointment[]>([]);
  private readonly known = signal<Appointment[]>([]);
  protected readonly drafts = signal<Record<string, RowDraft>>({});
  /** Bloqueos de agenda del día; si no se pueden leer, la grilla sigue sin marcarlos. */
  protected readonly bloqueos = signal<ScheduleBlock[]>([]);
  /** Horarios especiales del día; si no se pueden leer, la grilla usa el horario normal. */
  private readonly exceptions = signal<ScheduleException[]>([]);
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
  /** Horas agregadas con «Adicional» que aún no se guardan. */
  private readonly extraHours = signal<string[]>([]);
  protected readonly choosingExtra = signal(false);
  protected readonly extraHour = signal('');
  protected readonly canAddExtra = computed(
    () => this.canEdit() && this.fecha() >= bogotaToday() && this.days().some((day) => !day.closed),
  );
  protected readonly extraOptions = computed(() => {
    const consultorio = this.activeConsultorio();
    const fecha = this.fecha();
    if (!consultorio) {
      return [];
    }
    const taken = [...this.citas().map((cita) => cita.hora), ...this.extraHours()];
    return additionalHours(
      consultorio,
      fecha,
      this.specialHours(),
      (hora) => !taken.includes(hora) && !blockFor(this.bloqueos(), consultorio, fecha, hora),
    );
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
      [...this.citas().map((cita) => cita.hora), ...this.extraHours()],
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
          const adicional = cita ? !!cita.adicional : this.extraHours().includes(line.hora);
          return { ...line, cita, bloqueo, adicional };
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
  /** Petición de la agenda en curso (carga o refresco): una nueva cancela la anterior. */
  private request: Subscription | null = null;
  /** Cuántas veces se cargó la agenda desde cero: cada carga descarta los borradores. */
  private loads = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.dropDrafts();
      this.request?.unsubscribe();
    });
    const visible = () => !this.document.hidden;
    interval(REFRESH_MS)
      .pipe(filter(visible), takeUntilDestroyed())
      .subscribe(() => {
        // Con la conexión lenta se espera la respuesta en curso en vez de cancelarla cada vez.
        if (!this.request || this.request.closed) {
          this.refresh();
        }
      });
    merge(fromEvent(this.document, 'visibilitychange'), fromEvent(this.document.defaultView!, 'online'))
      .pipe(filter(visible), takeUntilDestroyed())
      .subscribe(() => this.refresh());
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

  protected openExtra(): void {
    this.extraHour.set(this.extraOptions()[0]?.horas[0] ?? '');
    this.choosingExtra.set(true);
  }

  protected chooseExtraHour(event: Event): void {
    this.extraHour.set((event.target as HTMLSelectElement).value);
  }

  /** Agrega la fila de esa hora y deja el cursor en la cédula: se llena y se guarda como cualquier otra. */
  protected addExtra(): void {
    const hora = this.extraHour();
    if (hora && !this.extraOptions().some((group) => group.horas.includes(hora))) {
      // La ocuparon o la bloquearon con el diálogo abierto: se propone otra.
      this.openExtra();
      return;
    }
    this.choosingExtra.set(false);
    if (!hora) {
      return;
    }
    this.extraHours.update((horas) => [...horas, hora]);
    afterNextRender(
      () => this.host.querySelector<HTMLInputElement>(`input[aria-label="Cédula ${hora}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  protected discardExtra(fecha: string, hora: string): void {
    this.cancelLookup(rowKey(fecha, hora));
    this.patchDraft(rowKey(fecha, hora), () => EMPTY_DRAFT);
    this.extraHours.update((horas) => horas.filter((item) => item !== hora));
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
    if (line.bloqueo && !this.draft(fecha, line.hora).conflicto) {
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
    return !sameFields(this.draft(fecha, hora), cita);
  }

  protected setAsistencia(fecha: string, hora: string, value: string): void {
    const key = rowKey(fecha, hora);
    this.cancelWait(key);
    this.patchDraft(key, () => ({ asistencia: value as RowDraft['asistencia'], error: '' }));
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

  /** Descarta lo escrito y muestra lo que hay en el servidor. */
  protected takeTheirs(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    this.cancelLookup(key);
    this.extraHours.update((horas) => horas.filter((item) => item !== hora));
    this.patchDraft(key, () => draftOf(cita));
  }

  /** Sigue con lo que cambió quien edita, puesto sobre la cita actual; «Guardar» lo escribe. */
  protected keepMine(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    this.patchDraft(key, (draft) => ({
      ...mergeMine(draft, draft.base, cita),
      base: cita,
      conflicto: null,
      error: '',
      avisoDesde: null,
    }));
    if (otherPatient(this.draft(fecha, hora))) {
      // El aviso de que la cita cambió tapaba este otro: hay que verlo antes de guardar.
      this.setDraftError(key, CONFLICT_MESSAGE);
    }
  }

  protected save(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    const draft = this.draft(fecha, hora);
    const consultorio = this.activeConsultorio();
    const adicional = cita ? !!cita.adicional : this.extraHours().includes(hora);
    const plan = planRowSave(draft, Boolean(cita));
    if (draft.saving) {
      return;
    }
    if (draft.avisoDesde !== null && performance.now() - draft.avisoDesde < CONFLICT_HOLD_MS) {
      this.setDraftError(key, draft.error || CONFLICT_MESSAGE);
      return;
    }
    if (!consultorio || plan.type === 'idle' || this.checkConflict(fecha, hora)) {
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
    const request: Observable<Appointment | void> | null =
      plan.type === 'clear' && cita
        ? this.api.deleteAppointment(cita.id)
        : plan.type === 'write' && cita
          ? this.api.updateAppointment(cita.id, rowPayload(plan))
          : plan.type === 'write'
            ? this.api.createAppointment({ ...rowPayload(plan), fecha, hora, consultorio, ...(adicional ? { adicional } : {}) })
            : null;
    if (!request) {
      return;
    }
    const send = () => {
      const { busqueda } = this.draft(fecha, hora);
      this.cancelLookup(key);
      this.patchDraft(key, () => ({ saving: true, error: '' }));
      const loads = this.loads;
      request.subscribe({
        next: (saved) => {
          if (this.fecha() !== fecha || this.activeConsultorio() !== consultorio) {
            return;
          }
          // Si se salió y se volvió a esta agenda, la fila ya es otra: la pone al día el refresco.
          if (loads === this.loads) {
            this.settleRow(fecha, hora, saved ? { ...saved, fecha, hora, consultorio } : null, draft);
          }
          this.refresh();
        },
        error: (error: unknown) => {
          // Solo en modo de ejemplo se guarda en este equipo. Con datos reales, un corte deja la fila
          // sin guardar y con lo escrito: el refresco siguiente borraría una copia local.
          if (serverUnavailable(error) && this.example()) {
            this.keepLocal(fecha, hora, consultorio, plan, cita, adicional);
            if (this.fecha() === fecha && this.activeConsultorio() === consultorio) {
              const source = demoAppointments();
              this.settleRow(
                fecha,
                hora,
                source.find((item) => item.fecha === fecha && item.hora === hora && item.consultorio === consultorio) ?? null,
                draft,
              );
              this.showAppointments(source, consultorio, fecha);
            }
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
          if (this.fecha() === fecha && this.activeConsultorio() === consultorio) {
            // Mientras se guardaba no se avisan choques: pudo llegar uno.
            this.checkConflict(fecha, hora);
          }
          if (OUTDATED_CODES.has(apiErrorCode(error) ?? '')) {
            this.refresh();
          }
        },
      });
    };
    const lookup = this.lookups.get(key);
    if (plan.type === 'write' && lookup && !lookup.closed) {
      this.sendAfterLookup(fecha, hora, send);
      return;
    }
    send();
  }

  /**
   * Guardar con la búsqueda pendiente: la lanza ya y espera su resultado, 2 s como máximo. Si lo
   * escrito no es del paciente no envía; otro Guardar, ya sin búsqueda pendiente, sí lo hace.
   */
  private sendAfterLookup(fecha: string, hora: string, send: () => void): void {
    const key = rowKey(fecha, hora);
    // Un guardado anterior que falló pudo volver a habilitar el botón: nunca hay dos en espera.
    this.waits.get(key)?.unsubscribe();
    this.waits.set(
      key,
      merge(this.lookupDone.pipe(filter((row) => row === key)), timer(SAVE_WAIT_MS))
        .pipe(take(1))
        .subscribe(() => {
          this.waits.delete(key);
          this.patchDraft(key, () => ({ saving: false }));
          // En la espera pudo llegar un refresco: la petición es para la cita que había al pulsar.
          if (!this.canEdit() || this.checkConflict(fecha, hora)) {
            return;
          }
          if (otherPatient(this.draft(fecha, hora))) {
            this.setDraftError(key, CONFLICT_MESSAGE);
            return;
          }
          send();
        }),
    );
    this.patchDraft(key, () => ({ saving: true, error: '' }));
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

  /** Marca la fila si la cita cambió desde que se empezó a editar: así nunca se guarda sobre otra. */
  private checkConflict(fecha: string, hora: string): boolean {
    const line = this.days()
      .flatMap((day) => day.lines)
      .find((item) => item.hora === hora);
    const draft = this.draft(fecha, hora);
    const conflicto = rowConflict(draft, draft.base, line?.cita ?? null, !!line?.bloqueo);
    this.patchDraft(rowKey(fecha, hora), () => ({ conflicto }));
    if (conflicto) {
      this.holdView([hora]);
    }
    return conflicto !== null;
  }

  private keepLocal(
    fecha: string,
    hora: string,
    consultorio: Consultorio,
    plan: ReturnType<typeof planRowSave>,
    cita: Appointment | null,
    adicional: boolean,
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
      ...(adicional ? { adicional } : {}),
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
      // Una fila en conflicto no se puede guardar así: no aparta al paciente.
      if (key === exceptKey || !key.startsWith(`${fecha}|`) || draft.conflicto) {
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
      next.avisoDesde = otherPatient(next) ? (next.avisoDesde ?? performance.now()) : null;
      return { ...current, [key]: next };
    });
  }

  /** Corta la pausa o la petición de la fila y quita su aviso. */
  private cancelLookup(key: string): void {
    this.stopLookup(key);
    this.patchDraft(key, () => ({ busqueda: null }));
  }

  private stopLookup(key: string): void {
    this.lookups.get(key)?.unsubscribe();
    this.lookups.delete(key);
  }

  private cancelLookups(): void {
    this.lookups.forEach((lookup) => lookup.unsubscribe());
    this.lookups.clear();
  }

  /** Olvida todo lo escrito, con sus búsquedas y sus Guardar en espera. */
  private dropDrafts(): void {
    this.waits.forEach((wait) => wait.unsubscribe());
    this.waits.clear();
    this.cancelLookups();
    this.drafts.set({});
  }

  private setDraftError(key: string, message: string): void {
    this.patchDraft(key, () => ({ saving: false, error: message }));
    if (message) {
      this.holdView([key.split('|')[1]]);
    }
  }

  /**
   * Algo va a aparecer o quitarse en la vista. La fila en la que trabaja la persona se queda donde
   * estaba, aunque la tabla crezca más arriba: así no se mueve bajo un clic en curso. Si el mensaje es
   * de esa misma fila sale debajo, y en la última visible quedaría tapado: se desplaza lo justo.
   * Se llama antes de que la vista cambie.
   * @param horas filas con un mensaje nuevo
   */
  private holdView(horas: string[] = []): void {
    // El servidor puede responder cuando ya se salió de la vista.
    if (this.destroyRef.destroyed) {
      return;
    }
    const focused = this.document.activeElement;
    const working = this.workingRow();
    const top = working?.getBoundingClientRect().top ?? 0;
    afterNextRender(
      () => {
        const table = working?.closest('.table-scroll');
        if (table && working) {
          table.scrollTop += working.getBoundingClientRect().top - top;
        }
        for (const hora of horas) {
          this.revealMessage(hora, focused);
        }
      },
      { injector: this.injector },
    );
  }

  private revealMessage(hora: string, focused: Element | null): void {
    const message = this.host.querySelector(`:is(.row-conflict, .row-error)[data-hora="${hora}"]`);
    const line = message?.previousElementSibling;
    if (message && (line?.contains(focused) || message.contains(focused)) && inView(line?.querySelector('.row-save'))) {
      message.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  /**
   * La fila bajo el mouse, que es donde caería un clic; si no, la del foco y, si esa no está a la
   * vista, la del centro de la tabla.
   */
  private workingRow(): Element | null {
    const hovered = this.host.querySelector('.agenda tbody tr:hover');
    if (hovered) {
      return hovered;
    }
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

  /**
   * La fila recién guardada deja de estar en edición, salvo lo que se escribió después de enviarla
   * (`sent`); las demás no se tocan.
   */
  private settleRow(fecha: string, hora: string, cita: Appointment | null, sent: RowDraft): void {
    const replaced = this.citas().find((item) => item.hora === hora);
    const settle = (citas: Appointment[]) => [
      ...citas.filter((item) => item.id !== replaced?.id && item.id !== cita?.id),
      ...(cita ? [cita] : []),
    ];
    this.citas.update(settle);
    this.known.update(settle);
    this.extraHours.update((horas) => horas.filter((item) => item !== hora));
    this.patchDraft(rowKey(fecha, hora), (draft) => ({
      ...draftOf(cita),
      ...changedFields(sent, draft),
      // Con otra cédula, la búsqueda ya es del paciente nuevo: su aviso sigue valiendo.
      ...(sent.cedula === draft.cedula
        ? {}
        : { busqueda: draft.busqueda, auto: draft.auto, telefonoPorConfirmar: draft.telefonoPorConfirmar }),
    }));
  }

  private showAppointments(source: Appointment[], consultorio: Consultorio, fecha: string): void {
    this.known.set(source);
    this.citas.set(source.filter((cita) => cita.consultorio === consultorio && cita.fecha === fecha));
    this.mergeDrafts(fecha);
  }

  /**
   * Pone al día las filas sin cambios y conserva las que alguien está escribiendo, avisando si la cita
   * cambió por debajo.
   */
  private mergeDrafts(fecha: string): void {
    const drafts = this.drafts();
    const citas = new Map(this.citas().map((cita) => [cita.hora, cita]));
    const editing = (hora: string) => {
      const draft = drafts[rowKey(fecha, hora)];
      return !!draft && (draft.saving || !sameFields(draft, draft.base));
    };
    // Una fila en edición no desaparece aunque cancelen su cita o cambie el horario del día.
    const extras = this.extraHours().filter((hora) => !citas.has(hora));
    this.extraHours.set(extras);
    const shown = new Set(this.days().flatMap((day) => day.lines.filter((line) => !line.lunch).map((line) => line.hora)));
    const hidden = Object.keys(drafts)
      .filter((key) => key.startsWith(`${fecha}|`))
      .map((key) => key.slice(fecha.length + 1))
      .filter((hora) => !shown.has(hora) && editing(hora));
    this.extraHours.set([...extras, ...hidden]);

    const next: Record<string, RowDraft> = {};
    for (const line of this.days().flatMap((day) => day.lines)) {
      if (line.lunch) {
        continue;
      }
      const key = rowKey(fecha, line.hora);
      const draft = drafts[key];
      if (draft?.saving) {
        next[key] = draft;
      } else if (draft && editing(line.hora) && !sameFields(draft, line.cita)) {
        const conflicto = rowConflict(draft, draft.base, line.cita, !!line.bloqueo);
        next[key] = { ...draft, conflicto, base: conflicto ? draft.base : line.cita };
      } else if (draft && sameFields(draft, line.cita)) {
        // Si estaba en edición, el servidor ya tiene lo mismo: el error de un guardado sin respuesta sobra.
        next[key] = { ...draft, base: line.cita, conflicto: null, error: editing(line.hora) ? '' : draft.error };
      } else {
        this.stopLookup(key);
        next[key] = draftOf(line.cita);
      }
    }
    this.drafts.set(next);
  }

  /** Carga visible, al abrir o al cambiar de fecha o consultorio: empieza sin borradores. */
  private load(): void {
    this.loads++;
    this.dropDrafts();
    this.request?.unsubscribe();
    const usuario = this.usuario();
    const consultorio = this.activeConsultorio();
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
    this.stale.set(false);
    this.extraHours.set([]);
    this.loadBlocks(fecha);
    this.loadExceptions(fecha);
    this.request = this.api.appointments({ from: fecha, to: fecha, consultorio }).subscribe({
      next: (citas) => {
        this.showAppointments(citas, consultorio, fecha);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (serverUnavailable(error)) {
          this.showAppointments(demoAppointments(), consultorio, fecha);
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

  /** Vuelve a pedir la agenda sin «Cargando…» y sin tocar lo que se está escribiendo. */
  private refresh(): void {
    const consultorio = this.activeConsultorio();
    if (!this.usuario() || !consultorio || this.loading()) {
      return;
    }
    const fecha = this.fecha();
    this.request?.unsubscribe();
    this.request = forkJoin({
      citas: this.api.appointments({ from: fecha, to: fecha, consultorio }),
      // Si estos fallan se conservan los que ya se ven.
      bloqueos: this.api.scheduleBlocks(fecha, fecha).pipe(catchError(() => of(null))),
      exceptions: this.api.scheduleExceptions(fecha, fecha).pipe(catchError(() => of(null))),
    })
      .pipe(timeout(REFRESH_TIMEOUT_MS))
      .subscribe({
        next: ({ citas, bloqueos, exceptions }) => {
          if (bloqueos) {
            this.bloqueos.set(bloqueos);
          }
          if (exceptions) {
            this.exceptions.set(exceptions);
          }
          const before = this.drafts();
          this.showAppointments(citas, consultorio, fecha);
          this.holdView(
            Object.entries(this.drafts())
              .filter(([key, draft]) => draft.conflicto && draft.conflicto !== before[key]?.conflicto)
              .map(([key]) => key.split('|')[1]),
          );
          this.example.set(false);
          this.errorMessage.set('');
          this.stale.set(false);
        },
        // Un corte momentáneo no pasa a datos de ejemplo: se queda lo último que se vio.
        error: () => {
          this.holdView();
          this.stale.set(!this.example() && !this.errorMessage());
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

function rowKey(fecha: string, hora: string): string {
  return `${fecha}|${hora}`;
}

function changedFields(before: RowDraft, after: RowDraft): Partial<RowDraft> {
  const fields = ['nombre', 'cedula', 'telefono', 'observacion', 'asistencia'] as const;
  return Object.fromEntries(fields.filter((field) => before[field] !== after[field]).map((field) => [field, after[field]]));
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
function otherPatient(draft: RowDraft): boolean {
  return !!patientNotice(draft.busqueda, draft)?.reemplazable;
}

/** Fila sin cambios, con los datos de la cita (o vacía). */
function draftOf(cita: Appointment | null): RowDraft {
  return {
    ...EMPTY_DRAFT,
    nombre: cita?.nombre ?? '',
    cedula: cita?.cedula ?? '',
    telefono: cita?.telefono ?? '',
    observacion: cita?.observacion ?? '',
    asistencia: cita?.asistencia ?? '',
    telefonoPorConfirmar: false,
    base: cita,
  };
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

