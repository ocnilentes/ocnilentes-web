import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { PanelApi } from '../../../panel/panel-api.service';
import { Seller } from '../../../panel/panel.models';
import { apiErrorMessage } from '../../../panel/auth.interceptor';
import { Modal } from '../../../shared/modal';

type ModalKind = 'closed' | 'create' | 'edit' | 'toggle';

interface SellerForm {
  nombre: string;
  casilla: string;
}

const NAME_MAX = 120;
const SLOT_MAX = 20;

/**
 * Vendedores y su casilla. La casilla de una orden entregada dice a quién se le paga la comisión, así
 * que un vendedor no se borra: se desactiva y sus entregas pasadas siguen siendo suyas.
 */
@Component({
  selector: 'app-panel-vendedores',
  imports: [Modal, NgTemplateOutlet],
  styleUrl: './panel-vendedores.css',
  templateUrl: './panel-vendedores.html',
})
export class PanelVendedores {
  private readonly api = inject(PanelApi);

  protected readonly NAME_MAX = NAME_MAX;
  protected readonly SLOT_MAX = SLOT_MAX;
  protected readonly loading = signal(true);
  protected readonly sending = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly modalError = signal('');
  protected readonly statusMessage = signal('');
  protected readonly sellers = signal<Seller[]>([]);
  protected readonly modal = signal<ModalKind>('closed');
  protected readonly target = signal<Seller | null>(null);
  protected readonly form = signal<SellerForm>({ nombre: '', casilla: '' });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.api.sellers().subscribe({
      next: (sellers) => {
        this.sellers.set(sellers);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.errorMessage.set(apiErrorMessage(error, 'No pudimos cargar los vendedores. Inténtalo de nuevo.'));
        this.loading.set(false);
      },
    });
  }

  protected openCreate(): void {
    this.open('create', null, { nombre: '', casilla: '' });
  }

  protected openEdit(seller: Seller): void {
    this.open('edit', seller, { nombre: seller.nombre, casilla: seller.casilla });
  }

  protected openToggle(seller: Seller): void {
    this.open('toggle', seller, { nombre: seller.nombre, casilla: seller.casilla });
  }

  protected closeModal(): void {
    if (this.sending()) {
      return;
    }
    this.modal.set('closed');
    this.target.set(null);
  }

  protected setField(field: keyof SellerForm, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.form.update((form) => ({ ...form, [field]: value }));
  }

  protected onEnter(event: Event): void {
    event.preventDefault();
    this.submit();
  }

  protected submit(): void {
    if (this.sending()) {
      return;
    }
    const kind = this.modal();
    const target = this.target();
    const nombre = this.form().nombre.trim();
    const casilla = this.form().casilla.trim();
    if (kind !== 'toggle' && (!nombre || !casilla)) {
      this.modalError.set('Escribe el nombre y la casilla del vendedor.');
      return;
    }

    const request =
      kind === 'create'
        ? this.api.createSeller({ nombre, casilla })
        : kind === 'edit' && target
          ? this.api.updateSeller(target.id, { nombre, casilla })
          : kind === 'toggle' && target
            ? this.api.updateSeller(target.id, { activo: !target.activo })
            : null;
    if (!request) {
      return;
    }

    this.sending.set(true);
    this.modalError.set('');
    request.subscribe({
      next: (saved) => {
        this.sending.set(false);
        this.sellers.update((sellers) => sortByName(upsert(sellers, saved)));
        this.statusMessage.set(statusText(kind, saved));
        this.modal.set('closed');
        this.target.set(null);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        this.modalError.set(apiErrorMessage(error, 'No pudimos guardar el vendedor. Inténtalo de nuevo.'));
      },
    });
  }

  private open(kind: ModalKind, target: Seller | null, form: SellerForm): void {
    this.target.set(target);
    this.form.set(form);
    this.modalError.set('');
    this.statusMessage.set('');
    this.modal.set(kind);
  }
}

function upsert(sellers: Seller[], saved: Seller): Seller[] {
  return sellers.some((seller) => seller.id === saved.id)
    ? sellers.map((seller) => (seller.id === saved.id ? saved : seller))
    : [...sellers, saved];
}

function sortByName(sellers: Seller[]): Seller[] {
  return [...sellers].sort((left, right) => left.nombre.localeCompare(right.nombre, 'es-CO'));
}

function statusText(kind: ModalKind, seller: Seller): string {
  if (kind === 'create') {
    return `${seller.nombre} quedó registrado con la casilla ${seller.casilla}.`;
  }
  if (kind === 'toggle') {
    return seller.activo ? `${seller.nombre} quedó activo.` : `${seller.nombre} quedó inactivo.`;
  }
  return `Se guardaron los cambios de ${seller.nombre}.`;
}
