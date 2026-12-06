import { Injectable, computed, signal } from '@angular/core';
import { PanelSession, PanelUser } from './panel.models';

const STORAGE_KEY = 'ocnilentes.panel.session';

@Injectable({ providedIn: 'root' })
export class SessionStore {
  private readonly session = signal<PanelSession | null>(readSession());

  readonly usuario = computed(() => this.session()?.usuario ?? null);
  readonly token = computed(() => this.session()?.token ?? null);

  set(session: PanelSession): void {
    this.session.set(session);
    writeSession(session);
  }

  setUsuario(usuario: PanelUser): void {
    const current = this.session();
    if (!current) {
      return;
    }
    this.set({ ...current, usuario });
  }

  clear(): void {
    this.session.set(null);
    if (typeof sessionStorage === 'undefined') {
      return;
    }
    sessionStorage.removeItem(STORAGE_KEY);
  }
}

function readSession(): PanelSession | null {
  if (typeof sessionStorage === 'undefined') {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as PanelSession;
    if (!parsed?.token || !parsed.usuario?.id || !parsed.usuario.rol || !parsed.usuario.nombre) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSession(session: PanelSession): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}
