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
  additionalHours,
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
import { Modal } from '../../../shared/modal';

/** Pausa al escribir la cédula antes de buscar al paciente. */
const LOOKUP_DEBOUNCE_MS = 600;
/**
 * Espera al salir de la cédula. El campo pierde el foco al presionar un botón: si el aviso saliera ya,
 * la fila crecería y el botón se correría antes de soltar, y ese clic se perdería.
 */
const LOOKUP_BLUR_MS = 300;

interface RowDraft extends PatientFields {
  cedula: string;
  observacion: string;
  asistencia: Asistencia | '';
  error: string;
  saving: boolean;
  /** Búsqueda del paciente por la cédula de la fila; null si no hay aviso que mostrar. */
  busqueda: LookupState | null;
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly asistenciaLabel = asistenciaLabel;
  protected readonly formatIsoDate = formatIsoDate;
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

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelLookups());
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
    this.choosingExtra.set(false);
    if (!hora) {
      return;
    }
    this.extraHours.update((horas) => [...horas, hora]);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLInputElement>(`input[aria-label="Cédula ${hora}"]`)?.focus(),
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
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), asistencia: value as RowDraft['asistencia'], error: '' },
    }));
  }

  protected setField(fecha: string, hora: string, field: 'nombre' | 'cedula' | 'telefono' | 'observacion' | 'asistencia', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.patchDraft(rowKey(fecha, hora), (draft) => ({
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
      )
        .pipe(
          take(1),
          // La sesión pudo perderse durante la pausa.
          filter(() => this.canEdit()),
          tap(() => this.patchDraft(key, () => ({ busqueda: { estado: 'buscando' } }))),
          switchMap(() => this.api.lookupPatient(cedula)),
        )
        .subscribe({
          next: (paciente) =>
            this.patchDraft(key, (draft) => ({
              ...fillPatient(draft, paciente),
              busqueda: { estado: 'listo', paciente },
              // «Escribe nombre…» ya no aplica si la búsqueda trajo los datos.
              error: paciente.encontrado ? '' : draft.error,
            })),
          error: () => this.patchDraft(key, () => ({ busqueda: { estado: 'error' } })),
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

  /** «Usar datos»: reemplaza lo escrito por lo registrado. */
  protected usePatient(fecha: string, hora: string): void {
    this.patchDraft(rowKey(fecha, hora), (draft) =>
      draft.busqueda?.estado === 'listo'
        ? { ...fillPatient(draft, draft.busqueda.paciente, true), error: '' }
        : {},
    );
  }

  protected save(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    const draft = this.draft(fecha, hora);
    const consultorio = this.activeConsultorio();
    const adicional = cita ? !!cita.adicional : this.extraHours().includes(hora);
    const plan = planRowSave(draft, Boolean(cita));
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
            ? this.api.createAppointment({ ...rowPayload(plan), fecha, hora, consultorio, ...(adicional ? { adicional } : {}) })
            : null;
    if (!request) {
      return;
    }
    this.cancelLookup(key);
    this.patchDraft(key, () => ({ saving: true, error: '' }));
    request.subscribe({
      next: () => {
        this.load(hora);
      },
      error: (error: unknown) => {
        if (serverUnavailable(error)) {
          this.keepLocal(fecha, hora, consultorio, plan, cita, adicional);
          this.load(hora);
          return;
        }
        this.setDraftError(key, apiErrorMessage(error, 'No pudimos guardar la fila. Inténtalo de nuevo.'));
      },
    });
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
      return { ...current, [key]: { ...draft, ...change(draft) } };
    });
  }

  /** Corta la pausa o la petición de la fila y quita su aviso. */
  private cancelLookup(key: string): void {
    this.lookups.get(key)?.unsubscribe();
    this.lookups.delete(key);
    this.patchDraft(key, () => ({ busqueda: null }));
  }

  private cancelLookups(): void {
    this.lookups.forEach((lookup) => lookup.unsubscribe());
    this.lookups.clear();
  }

  private setDraftError(key: string, message: string): void {
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), saving: false, error: message },
    }));
  }

  /** Adicionales sin guardar, con lo escrito: al guardar otra fila no se pierden. */
  private pendingExtras(fecha: string, saved: string): Record<string, RowDraft> {
    return Object.fromEntries(
      this.extraHours()
        .filter((hora) => hora !== saved)
        .map((hora) => [hora, { ...(this.drafts()[rowKey(fecha, hora)] ?? EMPTY_DRAFT), busqueda: null }]),
    );
  }

  private restoreExtras(fecha: string, pending: Record<string, RowDraft>): void {
    // Si entretanto alguien ocupó esa hora, se ve su cita.
    const taken = new Set(this.citas().map((cita) => cita.hora));
    const kept = Object.entries(pending).filter(([hora]) => !taken.has(hora));
    this.extraHours.set(kept.map(([hora]) => hora));
    this.drafts.update((drafts) => ({
      ...drafts,
      ...Object.fromEntries(kept.map(([hora, draft]) => [rowKey(fecha, hora), draft])),
    }));
  }

  private resetDrafts(): void {
    this.cancelLookups();
    const next: Record<string, RowDraft> = {};
    for (const day of this.days()) {
      for (const line of day.lines) {
        if (line.lunch) {
          continue;
        }
        next[rowKey(day.fecha, line.hora)] = {
          nombre: line.cita?.nombre ?? '',
          cedula: line.cita?.cedula ?? '',
          telefono: line.cita?.telefono ?? '',
          observacion: line.cita?.observacion ?? '',
          asistencia: line.cita?.asistencia ?? '',
          error: '',
          saving: false,
          auto: {},
          busqueda: null,
        };
      }
    }
    this.drafts.set(next);
  }

  /** @param saved hora recién guardada: los demás adicionales sin guardar se conservan */
  private load(saved?: string): void {
    this.cancelLookups();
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
    const pending = saved === undefined ? {} : this.pendingExtras(fecha, saved);
    this.extraHours.set(Object.keys(pending));
    this.loadBlocks(fecha);
    this.loadExceptions(fecha);
    this.api.appointments({ from: fecha, to: fecha, consultorio }).subscribe({
      next: (citas) => {
        this.known.set(citas);
        this.citas.set(citas.filter((cita) => cita.consultorio === consultorio && cita.fecha === fecha));
        this.resetDrafts();
        this.restoreExtras(fecha, pending);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (serverUnavailable(error)) {
          const source = demoAppointments();
          this.known.set(source);
          this.citas.set(source.filter((cita) => cita.consultorio === consultorio && cita.fecha === fecha));
          this.resetDrafts();
          this.restoreExtras(fecha, pending);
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

