import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Modal, ModalVariant } from './modal';

@Component({
  imports: [Modal],
  template: `
    <button id="opener" type="button" (click)="open.set(true)">Abrir</button>
    @if (open()) {
      <app-modal
        [variant]="variant()"
        heading="¿Seguro?"
        confirmLabel="Sí"
        [cancelLabel]="cancelLabel()"
        [busy]="busy()"
        (confirmed)="confirmed = confirmed + 1"
        (cancelled)="cancelled = cancelled + 1; open.set(false)"
      >
        <p>Texto del modal</p>
      </app-modal>
    }
  `,
})
class Host {
  readonly open = signal(false);
  readonly variant = signal<ModalVariant>('success');
  readonly cancelLabel = signal('Cancelar');
  readonly busy = signal(false);
  confirmed = 0;
  cancelled = 0;
}

describe('Modal', () => {
  function setup(variant: ModalVariant = 'success') {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    const host = fixture.componentInstance;
    host.variant.set(variant);
    fixture.detectChanges();
    const opener = fixture.nativeElement.querySelector('#opener') as HTMLButtonElement;
    opener.focus();
    opener.click();
    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const buttons = Array.from(dialog.querySelectorAll('button')) as HTMLButtonElement[];
    return { fixture, host, opener, dialog, buttons };
  }

  const key = (target: HTMLElement, init: KeyboardEventInit) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));

  it('is an accessible dialog with title and description', () => {
    const { dialog } = setup();
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const title = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
    const body = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
    expect(title?.textContent).toBe('¿Seguro?');
    expect(body?.textContent).toContain('Texto del modal');
  });

  it('focuses the main action, and the safe one in the danger variant', () => {
    const success = setup();
    expect(document.activeElement).toBe(success.buttons[1]);
    expect(success.buttons[1].textContent?.trim()).toBe('Sí');
    TestBed.resetTestingModule();
    const danger = setup('danger');
    expect(document.activeElement).toBe(danger.buttons[0]);
    expect(danger.buttons[0].textContent?.trim()).toBe('Cancelar');
  });

  it('traps Tab inside the dialog', () => {
    const { dialog, buttons } = setup();
    buttons[1].focus();
    key(dialog, { key: 'Tab' });
    expect(document.activeElement).toBe(buttons[0]);
    key(dialog, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(buttons[1]);
  });

  it('cancels with Escape and returns focus to the opener', () => {
    const { fixture, host, opener, dialog } = setup();
    key(dialog, { key: 'Escape' });
    fixture.detectChanges();
    expect(host.cancelled).toBe(1);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('ignores Escape and disables buttons while busy', () => {
    const { fixture, host, dialog } = setup();
    host.busy.set(true);
    fixture.detectChanges();
    key(dialog, { key: 'Escape' });
    expect(host.cancelled).toBe(0);
    expect(Array.from(dialog.querySelectorAll('button')).every((b) => b.disabled)).toBe(true);
  });

  it('emits confirmed from the main button', () => {
    const { host, buttons } = setup();
    buttons[1].click();
    expect(host.confirmed).toBe(1);
  });
});
