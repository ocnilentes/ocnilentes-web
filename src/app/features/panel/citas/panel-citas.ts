import { Component, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Appointment, Asistencia, Consultorio, ScheduleBlock, ScheduleException } from '../../../panel/panel.models';
import { blockFor, blockScheduleLabel } from '../../../panel/schedule-blocks';
import { exceptionFor, lunchLabel } from '../../../panel/schedule-exceptions';
import { PanelApi } from '../../../panel/panel-api.service';
import {
  demoAppointments,
  forgetDemoAppointment,
  rememberDemoAppointment,
  replaceDemoAppointment,
} from '../../../panel/demo-appointments';
import { agendaRows, normalizeCedula, planRowSave, weekdayLabel } from '../../../panel/appointment-schedule';
import { bogotaToday, canEditAppointments, consultorioOf } from '../../../panel/panel-access';
import { apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { ASISTENCIA_OPTIONS, asistenciaLabel, attendanceTone, formatIsoDate } from '../../../panel/panel-text';
import { SessionStore } from '../../../panel/session.store';

interface RowDraft {
  nombre: string;
  cedula: string;
  telefono: string;
  observacion: string;
  asistencia: Asistencia | '';
  error: string;
  saving: boolean;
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
      this.citas().map((cita) => cita.hora),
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

  constructor() {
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
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), asistencia: value as RowDraft['asistencia'], error: '' },
    }));
  }

  protected setField(fecha: string, hora: string, field: 'nombre' | 'cedula' | 'telefono' | 'observacion' | 'asistencia', event: Event): void {
    const key = rowKey(fecha, hora);
    const value = (event.target as HTMLInputElement).value;
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), [field]: value, error: '' },
    }));
  }

  protected save(fecha: string, hora: string, cita: Appointment | null): void {
    const key = rowKey(fecha, hora);
    const draft = this.draft(fecha, hora);
    const consultorio = this.activeConsultorio();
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
            ? this.api.createAppointment({ ...rowPayload(plan), fecha, hora, consultorio })
            : null;
    if (!request) {
      return;
    }
    this.drafts.update((current) => ({ ...current, [key]: { ...current[key], saving: true, error: '' } }));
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
      },
    });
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

  private setDraftError(key: string, message: string): void {
    this.drafts.update((current) => ({
      ...current,
      [key]: { ...(current[key] ?? EMPTY_DRAFT), saving: false, error: message },
    }));
  }

  private resetDrafts(): void {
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
        };
      }
    }
    this.drafts.set(next);
  }

  private load(): void {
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

