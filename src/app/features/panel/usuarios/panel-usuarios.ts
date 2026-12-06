import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { apiErrorMessage, serverUnavailable } from '../../../panel/auth.interceptor';
import { demoStaffUsers } from '../../../panel/demo-users';
import { assignableRoles, canManageRole } from '../../../panel/panel-access';
import { PanelApi } from '../../../panel/panel-api.service';
import { roleLabel } from '../../../panel/panel-text';
import { PanelRole, StaffUser, UpdateStaffUserRequest } from '../../../panel/panel.models';
import { SessionStore } from '../../../panel/session.store';
import {
  FieldErrors,
  NAME_MAX,
  PASSWORD_MAX,
  UserField,
  UserFormValue,
  fieldForError,
  newPasswordErrors,
  newUserRequest,
  sortByUsername,
  userChanges,
} from '../../../panel/staff-users';
import { Modal } from '../../../shared/modal';

type ModalKind = 'closed' | 'create' | 'edit' | 'toggle' | 'password';

const EMPTY_FORM: UserFormValue = {
  usuario: '',
  nombre: '',
  rol: '',
  consultorio: '',
  contrasena: '',
  confirmacion: '',
};

@Component({
  selector: 'app-panel-usuarios',
  imports: [Modal, NgTemplateOutlet],
  templateUrl: './panel-usuarios.html',
  styleUrl: './panel-usuarios.css',
})
export class PanelUsuarios {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);

  protected readonly roleLabel = roleLabel;
  protected readonly NAME_MAX = NAME_MAX;
  protected readonly PASSWORD_MAX = PASSWORD_MAX;

  protected readonly loading = signal(true);
  protected readonly example = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly statusMessage = signal('');
  protected readonly users = signal<StaffUser[]>([]);

  protected readonly modal = signal<ModalKind>('closed');
  protected readonly target = signal<StaffUser | null>(null);
  protected readonly form = signal<UserFormValue>(EMPTY_FORM);
  protected readonly fieldErrors = signal<FieldErrors>({});
  protected readonly modalError = signal('');
  protected readonly sending = signal(false);

  private readonly actorRole = computed<PanelRole>(() => this.session.usuario()?.rol ?? 'SIN_ACCESO');
  protected readonly roleOptions = computed(() =>
    assignableRoles(this.actorRole()).map((rol) => ({ value: rol, label: roleLabel(rol) })),
  );
  protected readonly editingSelf = computed(() => this.isSelf(this.target()));
  /** Cambiar el rol de otro usuario le cierra la sesión: se avisa antes de guardar. */
  protected readonly roleChanged = computed(() => {
    const target = this.target();
    return this.modal() === 'edit' && !!target && !this.editingSelf() && this.form().rol !== target.rol;
  });

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.users().subscribe({
      next: (users) => {
        this.example.set(false);
        this.users.set(sortByUsername(users));
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.loading.set(false);
        if (serverUnavailable(error)) {
          this.example.set(true);
          this.users.set(this.visibleDemoUsers());
          return;
        }
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar los usuarios. Inténtalo de nuevo.'));
      },
    });
  }

  // ---------- Reglas por fila ----------

  protected isSelf(user: StaffUser | null): boolean {
    return !!user && user.id === this.session.usuario()?.id;
  }

  protected canManage(user: StaffUser): boolean {
    return canManageRole(this.actorRole(), user.rol);
  }

  protected canEdit(user: StaffUser): boolean {
    return this.canManage(user);
  }

  /** Nadie se desactiva a sí mismo. */
  protected canToggle(user: StaffUser): boolean {
    return this.canManage(user) && !this.isSelf(user);
  }

  /** La propia contraseña se cambia desde el menú del usuario, con la contraseña actual. */
  protected canResetPassword(user: StaffUser): boolean {
    return this.canManage(user) && !this.isSelf(user);
  }

  protected lockedReason(user: StaffUser): string {
    if (!this.canManage(user)) {
      return this.isSelf(user)
        ? 'Tu propio acceso lo gestiona super administración.'
        : 'Solo super administración gestiona este usuario.';
    }
    return '';
  }

  // ---------- Formulario ----------

  protected setField(field: UserField, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.form.update((form) => ({ ...form, [field]: value }));
    this.fieldErrors.update((errors) => {
      const { [field]: _removed, ...rest } = errors;
      return rest;
    });
    this.modalError.set('');
  }

  protected fieldError(field: UserField): string {
    return this.fieldErrors()[field] ?? '';
  }

  protected openCreate(): void {
    this.target.set(null);
    const options = this.roleOptions();
    this.form.set({ ...EMPTY_FORM, rol: options.length === 1 ? options[0].value : '' });
    this.openModal('create');
  }

  protected openEdit(user: StaffUser): void {
    if (!this.canEdit(user)) {
      return;
    }
    this.target.set(user);
    this.form.set({
      ...EMPTY_FORM,
      usuario: user.usuario,
      nombre: user.nombre,
      rol: user.rol === 'SIN_ACCESO' ? '' : user.rol,
      consultorio: user.consultorio ?? '',
    });
    this.openModal('edit');
  }

  protected openToggle(user: StaffUser): void {
    if (!this.canToggle(user)) {
      return;
    }
    this.target.set(user);
    this.openModal('toggle');
  }

  protected openPassword(user: StaffUser): void {
    if (!this.canResetPassword(user)) {
      return;
    }
    this.target.set(user);
    this.form.set(EMPTY_FORM);
    this.openModal('password');
  }

  protected closeModal(): void {
    if (this.sending()) {
      return;
    }
    this.modal.set('closed');
  }

  /** Enter en un campo envía el formulario del modal. */
  protected onEnter(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      event.preventDefault();
      this.submit();
    }
  }

  protected submit(): void {
    if (this.sending()) {
      return;
    }
    switch (this.modal()) {
      case 'create':
        return this.submitCreate();
      case 'edit':
        return this.submitEdit();
      case 'toggle':
        return this.submitToggle();
      case 'password':
        return this.submitPassword();
    }
  }

  private submitCreate(): void {
    const result = newUserRequest(this.form(), assignableRoles(this.actorRole()));
    if ('errors' in result) {
      this.fieldErrors.set(result.errors);
      return;
    }
    const { payload } = result;
    if (this.example()) {
      if (this.users().some((user) => user.usuario === payload.usuario)) {
        this.fieldErrors.set({ usuario: 'Ese usuario ya existe. Elige otro.' });
        return;
      }
      const created: StaffUser = {
        id: `demo-${Date.now()}`,
        usuario: payload.usuario,
        nombre: payload.nombre,
        rol: payload.rol,
        ...(payload.consultorio ? { consultorio: payload.consultorio } : {}),
        activo: true,
      };
      this.finish(created, `Se creó el usuario de ${created.nombre} en este ejemplo (no se guardó en el servidor).`);
      return;
    }
    this.send(this.api.createUser(payload), (user) => this.finish(user, `Listo: ${user.nombre} ya puede ingresar como «${user.usuario}».`));
  }

  private submitEdit(): void {
    const target = this.target();
    if (!target) {
      return;
    }
    const result = userChanges(target, this.form(), assignableRoles(this.actorRole()), this.editingSelf());
    if ('errors' in result) {
      this.fieldErrors.set(result.errors);
      return;
    }
    const { changes } = result;
    if (Object.keys(changes).length === 0) {
      this.modal.set('closed');
      return;
    }
    const signOut = changes.rol ? ` ${target.nombre} deberá volver a iniciar sesión.` : '';
    this.update(target, changes, (user) => `Se guardaron los cambios de ${user.nombre}.${signOut}`);
  }

  private submitToggle(): void {
    const target = this.target();
    if (!target) {
      return;
    }
    const activo = !target.activo;
    this.update(target, { activo }, (user) =>
      activo
        ? `El usuario de ${user.nombre} quedó activo: puede volver a ingresar.`
        : `El usuario de ${user.nombre} quedó inactivo y su sesión se cerró.`,
    );
  }

  private submitPassword(): void {
    const target = this.target();
    if (!target) {
      return;
    }
    const { contrasena, confirmacion } = this.form();
    const errors = newPasswordErrors(contrasena, confirmacion);
    if (Object.keys(errors).length > 0) {
      this.fieldErrors.set(errors);
      return;
    }
    if (this.example()) {
      this.finish(null, `En este ejemplo la contraseña de ${target.nombre} no se cambia en el servidor.`);
      return;
    }
    this.send(this.api.resetUserPassword(target.id, contrasena), () =>
      this.finish(null, `La contraseña de ${target.nombre} quedó cambiada. Compártela por un medio seguro.`),
    );
  }

  private update(target: StaffUser, changes: UpdateStaffUserRequest, message: (user: StaffUser) => string): void {
    if (this.example()) {
      const updated = applyChanges(target, changes);
      this.finish(updated, `${message(updated)} (Solo en este ejemplo.)`);
      return;
    }
    this.send(this.api.updateUser(target.id, changes), (user) => this.finish(user, message(user)));
  }

  private send<T>(request: Observable<T>, done: (value: T) => void): void {
    this.sending.set(true);
    this.modalError.set('');
    request.subscribe({
      next: (value) => {
        this.sending.set(false);
        done(value);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const message = apiErrorMessage(error, 'No pudimos guardar el cambio. Inténtalo de nuevo.');
        const field = fieldForError(error);
        if (field && this.modal() !== 'toggle') {
          this.fieldErrors.set({ [field]: message });
          return;
        }
        this.modalError.set(message);
      },
    });
  }

  /** Cierra el modal, deja la fila al día y muestra el resultado. */
  private finish(user: StaffUser | null, message: string): void {
    if (user) {
      this.users.update((users) => sortByUsername([...users.filter((item) => item.id !== user.id), user]));
      const current = this.session.usuario();
      if (current && current.id === user.id && current.nombre !== user.nombre) {
        this.session.setUsuario({ ...current, nombre: user.nombre });
      }
    }
    this.modal.set('closed');
    this.statusMessage.set(message);
  }

  private openModal(kind: ModalKind): void {
    this.fieldErrors.set({});
    this.modalError.set('');
    this.statusMessage.set('');
    this.modal.set(kind);
  }

  /** En el ejemplo, ADMIN tampoco ve a otros administradores. */
  private visibleDemoUsers(): StaffUser[] {
    const actor = this.actorRole();
    const self = this.session.usuario()?.id;
    return demoStaffUsers().filter((user) => user.id === self || canManageRole(actor, user.rol));
  }
}

function applyChanges(user: StaffUser, changes: UpdateStaffUserRequest): StaffUser {
  const rol = changes.rol ?? user.rol;
  const consultorio = rol === 'DOCTOR' ? (changes.consultorio ?? user.consultorio) : undefined;
  const { consultorio: _old, ...rest } = user;
  return {
    ...rest,
    ...(changes.nombre !== undefined ? { nombre: changes.nombre } : {}),
    ...(changes.activo !== undefined ? { activo: changes.activo } : {}),
    rol,
    ...(consultorio ? { consultorio } : {}),
  };
}
